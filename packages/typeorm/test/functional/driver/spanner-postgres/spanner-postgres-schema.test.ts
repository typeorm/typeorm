import "reflect-metadata"
import { expect } from "chai"
import sinon from "sinon"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { EntitySchema } from "../../../../src/entity-schema/EntitySchema"
import type { SpannerPostgresDriver } from "../../../../src/driver/spanner-postgres/SpannerPostgresDriver"
import type { SpannerPostgresQueryRunner } from "../../../../src/driver/spanner-postgres/SpannerPostgresQueryRunner"
import { DataTypeNotSupportedError } from "../../../../src/error/DataTypeNotSupportedError"
import { TypeORMError } from "../../../../src/error/TypeORMError"
import { Table } from "../../../../src/schema-builder/table/Table"
import { TableColumn } from "../../../../src/schema-builder/table/TableColumn"
import { TableForeignKey } from "../../../../src/schema-builder/table/TableForeignKey"
import { TableIndex } from "../../../../src/schema-builder/table/TableIndex"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { spyOnSchemaUpdates } from "./spanner-postgres-test-utils"

const accountColumns = {
    id: { type: "varchar", length: 36, primary: true, generated: "uuid" },
    name: { type: "varchar", length: 100 },
    email: { type: "varchar", length: 200, nullable: true },
    note: { type: "varchar", length: 50, default: "it's" },
    counter: { type: "int", default: 0 },
    active: { type: Boolean, default: true },
    big: { type: "bigint", nullable: true },
    amount: { type: "numeric", nullable: true },
    meta: { type: "jsonb", default: { a: 1 } },
    day: { type: "date", nullable: true },
    bin: { type: Buffer, nullable: true },
    tags: { type: "varchar", length: 20, array: true, nullable: true },
    createdAt: { type: "timestamptz", createDate: true },
    updatedAt: { type: "timestamptz", updateDate: true },
} as const

const accountOptions = {
    name: "Account",
    tableName: "pgs_account",
    columns: accountColumns,
    indices: [
        { name: "IDX_pgs_account_name", columns: ["name"], unique: true },
        { name: "IDX_pgs_account_email_name", columns: ["email", "name"] },
    ],
    uniques: [{ name: "UQ_pgs_account_note_big", columns: ["note", "big"] }],
}

const Account = new EntitySchema<any>({
    ...accountOptions,
    columns: { ...accountColumns } as any,
})

const Parent = new EntitySchema<any>({
    name: "Parent",
    tableName: "pgs_parent",
    columns: {
        id: { type: "uuid", primary: true, generated: "uuid" },
        name: { type: "varchar", length: 20 },
    },
    relations: {
        kids: {
            type: "one-to-many",
            target: "Kid",
            inverseSide: "parent",
            cascade: true,
        },
    },
})

const Kid = new EntitySchema<any>({
    name: "Kid",
    tableName: "pgs_kid",
    columns: {
        id: { type: "uuid", primary: true, generated: "uuid" },
        name: { type: "varchar", length: 20 },
    },
    relations: {
        parent: {
            type: "many-to-one",
            target: "Parent",
            joinColumn: { name: "parentId" },
            inverseSide: "kids",
            onDelete: "CASCADE",
        },
    },
})

const Post = new EntitySchema<any>({
    name: "Post",
    tableName: "pgs_post",
    columns: {
        id: { type: "uuid", primary: true, generated: "uuid" },
        title: { type: "varchar", length: 50 },
    },
    relations: {
        tags: {
            type: "many-to-many",
            target: "Tag",
            joinTable: { name: "pgs_post_tags" },
            inverseSide: "posts",
        },
    },
})

const Tag = new EntitySchema<any>({
    name: "Tag",
    tableName: "pgs_tag",
    columns: {
        id: { type: "uuid", primary: true, generated: "uuid" },
        label: { type: "varchar", length: 20 },
    },
    relations: {
        posts: { type: "many-to-many", target: "Post", inverseSide: "tags" },
    },
})

const entities = [Account, Parent, Kid, Post, Tag]

const schemaDiff = async (dataSource: DataSource) =>
    (await dataSource.driver.createSchemaBuilder().log()).upQueries.map(
        (query) => query.query,
    )

describe("driver > spanner-postgres > schema", () => {
    describe("synchronize", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                enabledDrivers: ["spanner-postgres"],
                entities,
                schemaCreate: false,
                dropSchema: true,
            })
        })
        after(() => closeTestingConnections(dataSources))

        const forEachDataSource = (
            fn: (dataSource: DataSource) => Promise<any>,
        ) => Promise.all(dataSources.map(fn))

        it("should create the whole schema with a single schema update", () =>
            forEachDataSource(async (dataSource) => {
                const spy = spyOnSchemaUpdates(dataSource)
                try {
                    await dataSource.synchronize()

                    expect(spy.calls).to.equal(1)
                    // tables, indexes, foreign keys and the junction table
                    const [statements] = spy.statements
                    expect(
                        statements.filter((s) => s.startsWith("CREATE TABLE")),
                    ).to.have.length(6)
                    expect(statements.some((s) => /^CREATE .*INDEX/.test(s))).to
                        .be.true
                    expect(statements.some((s) => /FOREIGN KEY/.test(s))).to.be
                        .true
                } finally {
                    spy.restore()
                }
            }))

        it("should do nothing on a second synchronize", () =>
            forEachDataSource(async (dataSource) => {
                await dataSource.synchronize()

                const spy = spyOnSchemaUpdates(dataSource)
                try {
                    await dataSource.synchronize()
                    expect(spy.calls).to.equal(0)
                } finally {
                    spy.restore()
                }

                const log = await dataSource.driver.createSchemaBuilder().log()
                expect(log.upQueries).to.have.length(0)
                expect(log.downQueries).to.have.length(0)
            }))

        it("should load the schema it created", () =>
            forEachDataSource(async (dataSource) => {
                await dataSource.synchronize()
                const queryRunner = dataSource.createQueryRunner()
                try {
                    const table = (await queryRunner.getTable("pgs_account"))!
                    const column = (name: string) =>
                        table.findColumnByName(name)!

                    expect(column("id").isPrimary).to.be.true
                    expect(column("name").length).to.equal("100")
                    expect(column("email").isNullable).to.be.true
                    expect(column("note").isNullable).to.be.false
                    expect(column("big").type).to.equal("bigint")
                    expect(column("meta").type).to.equal("jsonb")
                    expect(column("tags").isArray).to.be.true
                    expect(table.indices.map((i) => i.name).sort()).to.include(
                        "IDX_pgs_account_name",
                    )

                    const kid = (await queryRunner.getTable("pgs_kid"))!
                    expect(
                        kid.foreignKeys.map((fk) => [
                            fk.columnNames,
                            fk.referencedTableName,
                            fk.onDelete,
                        ]),
                    ).to.deep.equal([[["parentId"], "pgs_parent", "CASCADE"]])

                    const junction =
                        (await queryRunner.getTable("pgs_post_tags"))!
                    expect(
                        junction.columns.filter((c) => c.isPrimary),
                    ).to.have.length(2)
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should converge to a changed entity, in a single schema update", async () => {
            const changed = new EntitySchema<any>({
                ...accountOptions,
                columns: {
                    ...accountColumns,
                    // longer
                    name: { type: "varchar", length: 150 },
                    // new default
                    note: {
                        type: "varchar",
                        length: 50,
                        default: "changed",
                    },
                    // now required
                    email: {
                        type: "varchar",
                        length: 200,
                        nullable: false,
                        default: "none",
                    },
                    // new columns
                    extra: { type: "varchar", length: 10, nullable: true },
                    level: { type: "int", default: 7 },
                    // nullable now
                    active: { type: Boolean, default: true, nullable: true },
                } as any,
                // one index dropped, one added
                indices: [
                    {
                        name: "IDX_pgs_account_name",
                        columns: ["name"],
                        unique: true,
                    },
                    { name: "IDX_pgs_account_extra", columns: ["extra"] },
                ],
            })
            const changedSources = await createTestingConnections({
                enabledDrivers: ["spanner-postgres"],
                entities: [changed, Parent, Kid, Post, Tag],
                schemaCreate: false,
                dropSchema: false,
            })
            try {
                await Promise.all(
                    changedSources.map(async (dataSource, index) => {
                        await dataSources[index].synchronize(true)

                        expect(await schemaDiff(dataSource)).to.not.be.empty

                        const spy = spyOnSchemaUpdates(dataSource)
                        try {
                            await dataSource.synchronize()
                            expect(spy.calls).to.equal(1)
                        } finally {
                            spy.restore()
                        }
                        expect(await schemaDiff(dataSource)).to.deep.equal([])

                        // and back to the original entity
                        expect(await schemaDiff(dataSources[index])).to.not.be
                            .empty
                        await dataSources[index].synchronize()
                        expect(
                            await schemaDiff(dataSources[index]),
                        ).to.deep.equal([])
                    }),
                )
            } finally {
                await closeTestingConnections(changedSources)
            }
        })

        it("should settle on array defaults and recreate an index whose null filter changed", async () => {
            const filtered = (nullFiltered: boolean) =>
                new EntitySchema<any>({
                    name: "Filtered",
                    tableName: "pgs_filtered",
                    columns: {
                        id: { type: "bigint", primary: true },
                        code: { type: "varchar", length: 20, nullable: true },
                        amounts: {
                            type: "numeric",
                            array: true,
                            default: "{}",
                        },
                        levels: {
                            type: "bigint",
                            array: true,
                            default: [1, 2],
                        },
                        odd: {
                            name: "x IS NOT NULL",
                            type: "varchar",
                            length: 20,
                            nullable: true,
                        },
                    },
                    indices: [
                        {
                            name: "IDX_pgs_filtered_code",
                            columns: ["code"],
                            nullFiltered,
                        },
                        // the filter Spanner reports has "IS NOT NULL" twice
                        {
                            name: "IDX_pgs_filtered_odd",
                            columns: ["odd", "code"],
                            nullFiltered: true,
                        },
                    ],
                })
            const plainSources = await createTestingConnections({
                enabledDrivers: ["spanner-postgres"],
                entities: [filtered(false)],
                schemaCreate: false,
                dropSchema: false,
            })
            const filteredSources = await createTestingConnections({
                enabledDrivers: ["spanner-postgres"],
                entities: [filtered(true)],
                schemaCreate: false,
                dropSchema: false,
            })
            try {
                await Promise.all(
                    plainSources.map(async (plain, index) => {
                        const nullFiltered = filteredSources[index]
                        await plain.synchronize()
                        // the database reports '{}'::numeric[] for the default
                        expect(await schemaDiff(plain)).to.deep.equal([])

                        expect(await schemaDiff(nullFiltered)).to.not.be.empty
                        await nullFiltered.synchronize()
                        expect(await schemaDiff(nullFiltered)).to.deep.equal([])
                        const queryRunner = nullFiltered.createQueryRunner()
                        try {
                            const { indices } =
                                (await queryRunner.getTable("pgs_filtered"))!
                            expect(
                                indices.map((index) => index.isNullFiltered),
                            ).to.deep.equal([true, true])
                        } finally {
                            await queryRunner.release()
                        }

                        await plain.synchronize()
                        expect(await schemaDiff(plain)).to.deep.equal([])
                    }),
                )
            } finally {
                await Promise.all(
                    plainSources.map(async (dataSource) => {
                        const queryRunner = dataSource.createQueryRunner()
                        try {
                            await queryRunner.dropTable("pgs_filtered", true)
                        } finally {
                            await queryRunner.release()
                        }
                    }),
                )
                await closeTestingConnections(plainSources)
                await closeTestingConnections(filteredSources)
            }
        })

        it("should settle on the defaults and index conditions of an entity, and detect their changes", async () => {
            const items = (label: string, where: string) =>
                new EntitySchema<any>({
                    name: "Items",
                    tableName: "pgs_items",
                    columns: {
                        id: { type: "bigint", primary: true },
                        label: { type: "varchar", length: 20, default: label },
                        code: { type: "varchar", length: 20, default: "007" },
                        // Spanner sorts the keys
                        config: {
                            type: "jsonb",
                            default: { zeta: 1, a: { y: null, b: [2, 1] } },
                        },
                        tags: {
                            type: "varchar",
                            array: true,
                            default: [
                                "a,b",
                                "it's",
                                "",
                                "NULL",
                                null,
                                'q"\\z',
                                "{x}",
                                "plain",
                            ],
                        },
                        flags: {
                            type: Boolean,
                            array: true,
                            default: [true, false],
                        },
                        first: { type: "bigint", nullable: true },
                        second: { type: "bigint", nullable: true },
                    },
                    indices: [
                        {
                            name: "IDX_pgs_items_partial",
                            columns: ["first", "second"],
                            where,
                        },
                    ],
                })
            const connect = (label: string, where: string) =>
                createTestingConnections({
                    enabledDrivers: ["spanner-postgres"],
                    entities: [items(label, where)],
                    schemaCreate: false,
                    dropSchema: false,
                })
            const oldSources = await connect("Abc", `"first" IS NOT NULL`)
            const newSources = await connect("abc", `"second" IS NOT NULL`)
            try {
                await Promise.all(
                    oldSources.map(async (oldSource, index) => {
                        const newSource = newSources[index]
                        await oldSource.synchronize()
                        expect(await schemaDiff(oldSource)).to.deep.equal([])

                        await oldSource
                            .getRepository("Items")
                            .insert({ id: "1" })
                        const row = await oldSource
                            .getRepository("Items")
                            .findOneByOrFail({ id: "1" })
                        expect(row.tags).to.deep.equal([
                            "a,b",
                            "it's",
                            "",
                            "NULL",
                            null,
                            'q"\\z',
                            "{x}",
                            "plain",
                        ])
                        expect(row.flags).to.deep.equal([true, false])

                        const changes = (await schemaDiff(newSource)).join("\n")
                        expect(changes).to.match(/SET DEFAULT 'abc'/)
                        expect(changes).to.match(
                            /CREATE INDEX .* WHERE "second" IS NOT NULL/,
                        )
                        await newSource.synchronize()
                        expect(await schemaDiff(newSource)).to.deep.equal([])
                    }),
                )
            } finally {
                await Promise.all(
                    oldSources.map(async (dataSource) => {
                        await using queryRunner = dataSource.createQueryRunner()
                        await queryRunner.dropTable("pgs_items", true)
                    }),
                )
                await closeTestingConnections(oldSources)
                await closeTestingConnections(newSources)
            }
        })

        it("should apply defaults and constraints of the created schema", () =>
            forEachDataSource(async (dataSource) => {
                await dataSource.synchronize(true)
                const accounts = dataSource.getRepository("Account")
                const saved = await accounts.save(
                    accounts.create({ name: "n1" }),
                )
                const row = await accounts.findOneByOrFail({ id: saved.id })

                expect([
                    row.note,
                    row.counter,
                    row.active,
                    row.meta,
                ]).to.deep.equal(["it's", 0, true, { a: 1 }])
                await expect(
                    accounts.save(accounts.create({ name: "n1" })),
                ).to.be.rejectedWith(/already exists|unique|duplicate/i)

                // ON DELETE CASCADE
                const parents = dataSource.getRepository("Parent")
                const parent = await parents.save(
                    parents.create({
                        name: "p",
                        kids: [{ name: "k1" }, { name: "k2" }],
                    }),
                )
                expect(await dataSource.getRepository("Kid").count()).to.equal(
                    2,
                )
                await parents.delete({ id: parent.id })
                expect(await dataSource.getRepository("Kid").count()).to.equal(
                    0,
                )
            }))
    })

    describe("query runner", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                enabledDrivers: ["spanner-postgres"],
                entities: [Account],
                schemaCreate: true,
                dropSchema: true,
            })
        })
        // drops the tables the test created, and creates the entities again
        afterEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        const forEachDataSource = (
            fn: (dataSource: DataSource) => Promise<any>,
        ) => Promise.all(dataSources.map(fn))

        it("should send a migration of tables, indexes and foreign keys as one schema update", () =>
            forEachDataSource(async (dataSource) => {
                const spy = spyOnSchemaUpdates(dataSource)
                await using queryRunner = dataSource.createQueryRunner()
                try {
                    for (const name of ["a", "b", "c"]) {
                        await queryRunner.createTable(
                            new Table({
                                name: `pgs_batch_${name}`,
                                columns: [
                                    {
                                        name: "id",
                                        type: "varchar",
                                        length: "36",
                                        isPrimary: true,
                                    },
                                    {
                                        name: "ref",
                                        type: "varchar",
                                        length: "36",
                                        isNullable: true,
                                    },
                                    {
                                        name: "v1",
                                        type: "bigint",
                                        isNullable: true,
                                    },
                                    {
                                        name: "v2",
                                        type: "varchar",
                                        length: "20",
                                        isNullable: true,
                                    },
                                ],
                            }),
                        )
                    }
                    for (const table of ["a", "b", "c"]) {
                        await queryRunner.createIndex(
                            `pgs_batch_${table}`,
                            new TableIndex({
                                name: `IDX_pgs_batch_${table}_v1`,
                                columnNames: ["v1"],
                            }),
                        )
                        await queryRunner.createIndex(
                            `pgs_batch_${table}`,
                            new TableIndex({
                                name: `IDX_pgs_batch_${table}_v2`,
                                columnNames: ["v2"],
                                isUnique: true,
                            }),
                        )
                    }
                    for (const [table, referenced] of [
                        ["b", "a"],
                        ["c", "b"],
                        ["a", "c"],
                    ]) {
                        await queryRunner.createForeignKey(
                            `pgs_batch_${table}`,
                            new TableForeignKey({
                                name: `FK_pgs_batch_${table}`,
                                columnNames: ["ref"],
                                referencedTableName: `pgs_batch_${referenced}`,
                                referencedColumnNames: ["id"],
                                onDelete: "CASCADE",
                            }),
                        )
                    }

                    // nothing was sent yet
                    expect(spy.calls).to.equal(0)
                    await queryRunner.release()

                    expect(spy.calls).to.equal(1)
                    // 3 tables + 6 indexes + 3 foreign keys
                    expect(spy.statements[0]).to.have.length(12)

                    await using verifier = dataSource.createQueryRunner()
                    const tables = await verifier.getTables([
                        "pgs_batch_a",
                        "pgs_batch_b",
                        "pgs_batch_c",
                    ])
                    expect(tables).to.have.length(3)
                    expect(
                        tables.reduce((n, t) => n + t.indices.length, 0),
                    ).to.equal(6)
                    expect(
                        tables.reduce((n, t) => n + t.foreignKeys.length, 0),
                    ).to.equal(3)
                } finally {
                    spy.restore()
                }
            }))

        it("should queue raw DDL and send it before the next statement that is not DDL", () =>
            forEachDataSource(async (dataSource) => {
                const spy = spyOnSchemaUpdates(dataSource)
                const queryRunner: any = dataSource.createQueryRunner()
                try {
                    await queryRunner.query(
                        `CREATE TABLE "rw_a" ("id" bigint NOT NULL, "v" varchar(10), PRIMARY KEY ("id"))`,
                    )
                    await queryRunner.query(
                        `/* comment */ CREATE INDEX "rw_a_v" ON "rw_a" ("v")`,
                    )
                    expect(spy.calls).to.equal(0)
                    expect(queryRunner.pendingDdl).to.have.length(2)

                    // the table exists for this SELECT: the DDL went first
                    expect(
                        await queryRunner.query(
                            `SELECT COUNT(*) AS n FROM "rw_a"`,
                        ),
                    ).to.deep.equal([{ n: 0 }])
                    expect(spy.calls).to.equal(1)
                    expect(spy.statements[0]).to.have.length(2)

                    // DML does not wait for later DDL, and DDL after DML waits again
                    await queryRunner.query(
                        `INSERT INTO "rw_a" ("id", "v") VALUES (1, 'x')`,
                    )
                    await queryRunner.query(
                        `ALTER TABLE "rw_a" ADD COLUMN "w" bigint`,
                    )
                    await queryRunner.query(`DROP INDEX "rw_a_v"`)
                    expect(queryRunner.pendingDdl).to.have.length(2)
                    expect(spy.calls).to.equal(1)

                    await (queryRunner as SpannerPostgresQueryRunner).flushDdl()
                    expect(spy.calls).to.equal(2)
                    expect(await queryRunner.hasColumn("rw_a", "w")).to.be.true
                } finally {
                    spy.restore()
                    await queryRunner.release()
                }
            }))

        it("should discard the DDL queued in a transaction that rolls back, and send it on commit", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner: any = dataSource.createQueryRunner()
                try {
                    await queryRunner.startTransaction()
                    await queryRunner.query(
                        `CREATE TABLE "rw_discard" ("id" bigint NOT NULL, PRIMARY KEY ("id"))`,
                    )
                    await queryRunner.rollbackTransaction()
                    expect(queryRunner.pendingDdl).to.have.length(0)
                    expect(await queryRunner.hasTable("rw_discard")).to.be.false

                    await queryRunner.startTransaction()
                    await queryRunner.query(
                        `CREATE TABLE "rw_kept" ("id" bigint NOT NULL, PRIMARY KEY ("id"))`,
                    )
                    await queryRunner.commitTransaction()
                    expect(await queryRunner.hasTable("rw_kept")).to.be.true
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should send the queued DDL when a transaction starts", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner: any = dataSource.createQueryRunner()
                try {
                    await queryRunner.query(
                        `CREATE TABLE "rw_before_tx" ("id" bigint NOT NULL, PRIMARY KEY ("id"))`,
                    )
                    await queryRunner.startTransaction()
                    expect(queryRunner.pendingDdl).to.have.length(0)
                    await queryRunner.rollbackTransaction()

                    expect(await queryRunner.hasTable("rw_before_tx")).to.be
                        .true
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should report a failing statement from the call that sends the batch", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner: any = dataSource.createQueryRunner()
                try {
                    await queryRunner.query(
                        `CREATE TABLE "rw_ok" ("id" bigint NOT NULL, PRIMARY KEY ("id"))`,
                    )
                    // not a Spanner type
                    await queryRunner.query(
                        `CREATE TABLE "rw_bad" ("id" smallint NOT NULL, PRIMARY KEY ("id"))`,
                    )

                    await expect(
                        (queryRunner as SpannerPostgresQueryRunner).flushDdl(),
                    ).to.be.rejectedWith(/smallint|int2/i)
                    expect(queryRunner.pendingDdl).to.have.length(0)
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should report the queued DDL to the subscribers when it is sent", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                const before = sinon.spy(queryRunner.broadcaster, "broadcast")
                const after = sinon.spy(
                    queryRunner.broadcaster,
                    "broadcastAfterQueryEvent",
                )
                const ddl = `CREATE TABLE "rw_events" ("id" bigint NOT NULL, PRIMARY KEY ("id"))`
                try {
                    await queryRunner.query(ddl)
                    expect(after.called).to.equal(false)

                    await (queryRunner as SpannerPostgresQueryRunner).flushDdl()
                    expect(before.calledWith("BeforeQuery", ddl)).to.equal(true)
                    expect(after.calledOnce).to.equal(true)
                    expect(after.firstCall.args.slice(1, 4)).to.deep.equal([
                        ddl,
                        undefined,
                        true,
                    ])
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should send the DDL queued by another query runner before a statement", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner: any = dataSource.createQueryRunner()
                try {
                    await queryRunner.query(
                        `CREATE TABLE "rw_shared" ("id" bigint NOT NULL, PRIMARY KEY ("id"))`,
                    )

                    await dataSource.query(
                        `INSERT INTO "rw_shared" ("id") VALUES (1)`,
                    )
                    expect(queryRunner.pendingDdl).to.have.length(0)
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should wait for the schema update another query runner is running", () =>
            forEachDataSource(async (dataSource) => {
                const database = (dataSource.driver as SpannerPostgresDriver)
                    .instanceDatabase
                const updateSchema = database.updateSchema.bind(database)
                let resume = () => {}
                const paused = new Promise<void>((resolve) => {
                    resume = resolve
                })
                const stub = sinon
                    .stub(database, "updateSchema")
                    .callsFake(async (statements: string[]) => {
                        await paused
                        return updateSchema(statements)
                    })
                const run = sinon.spy(database, "run")
                await using queryRunner = dataSource.createQueryRunner()
                try {
                    await queryRunner.query(
                        `CREATE TABLE "rw_running" ("id" bigint NOT NULL, PRIMARY KEY ("id"))`,
                    )
                    const flushed = (
                        queryRunner as SpannerPostgresQueryRunner
                    ).flushDdl()

                    // the table does not exist yet, so the read is not sent
                    const read = dataSource.query(
                        `SELECT COUNT(*) AS n FROM "rw_running"`,
                    )
                    await new Promise((resolve) => {
                        setTimeout(resolve, 200)
                    })
                    expect(run.called).to.equal(false)

                    resume()
                    expect(await read).to.deep.equal([{ n: 0 }])
                    await flushed
                } finally {
                    resume()
                    run.restore()
                    stub.restore()
                }
            }))

        it("should keep the DDL another query runner queued in a transaction", () =>
            forEachDataSource(async (dataSource) => {
                const spy = spyOnSchemaUpdates(dataSource)
                const queryRunner: any = dataSource.createQueryRunner()
                try {
                    await queryRunner.startTransaction()
                    await queryRunner.query(
                        `CREATE TABLE "rw_tx_only" ("id" bigint NOT NULL, PRIMARY KEY ("id"))`,
                    )

                    await dataSource.query(`SELECT 1`)
                    expect(spy.calls).to.equal(0)

                    await queryRunner.rollbackTransaction()
                    expect(await queryRunner.hasTable("rw_tx_only")).to.be.false
                } finally {
                    spy.restore()
                    await queryRunner.release()
                }
            }))

        it("should send on release the DDL queued while it sends the queue", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                const spy = spyOnSchemaUpdates(dataSource)
                try {
                    await queryRunner.query(
                        `CREATE TABLE "rw_first" ("id" bigint PRIMARY KEY)`,
                    )
                    const released = queryRunner.release()
                    await queryRunner.query(
                        `CREATE TABLE "rw_second" ("id" bigint PRIMARY KEY)`,
                    )
                    await released

                    // sent by release, not by the next statement
                    expect(spy.statements).to.deep.equal([
                        [`CREATE TABLE "rw_first" ("id" bigint PRIMARY KEY)`],
                        [`CREATE TABLE "rw_second" ("id" bigint PRIMARY KEY)`],
                    ])
                } finally {
                    spy.restore()
                }

                const checker = dataSource.createQueryRunner()
                try {
                    expect(await checker.hasTable("rw_first")).to.be.true
                    expect(await checker.hasTable("rw_second")).to.be.true
                } finally {
                    await checker.release()
                }
            }))

        it("should forget the tables of a schema update that failed", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner: any = dataSource.createQueryRunner()
                const updateSchema = sinon
                    .stub(queryRunner, "updateSchema")
                    .rejects(new Error("schema update failed"))
                try {
                    await queryRunner.createTable(
                        new Table({
                            name: "rw_stale",
                            columns: [
                                { name: "id", type: "bigint", isPrimary: true },
                            ],
                        }),
                    )
                    await expect(
                        (queryRunner as SpannerPostgresQueryRunner).flushDdl(),
                    ).to.be.rejectedWith("schema update failed")
                    updateSchema.restore()

                    // the table is read from Spanner, where it does not exist
                    await expect(
                        queryRunner.addColumn(
                            "rw_stale",
                            new TableColumn({
                                name: "v",
                                type: "bigint",
                                isNullable: true,
                            }),
                        ),
                    ).to.be.rejectedWith(TypeORMError, /does not exist/)
                } finally {
                    updateSchema.restore()
                    await queryRunner.release()
                }
            }))

        it("should find tables and columns inside a transaction, after DML", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    await queryRunner.startTransaction()
                    await queryRunner.query(
                        `INSERT INTO "pgs_account" ("name") VALUES ('in tx')`,
                    )

                    // Spanner rejects INFORMATION_SCHEMA in a read-write transaction
                    expect(await queryRunner.hasTable("pgs_account")).to.be.true
                    expect(await queryRunner.hasTable("pgs_nope")).to.be.false
                    expect(await queryRunner.hasColumn("pgs_account", "note"))
                        .to.be.true
                    expect(await queryRunner.hasColumn("pgs_account", "nope"))
                        .to.be.false
                    expect(await queryRunner.getTable("pgs_account")).to.not.be
                        .undefined

                    await queryRunner.rollbackTransaction()
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should know the schemas and the database", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    expect(await queryRunner.hasSchema("public")).to.be.true
                    expect(await queryRunner.hasSchema("pgs_nope")).to.be.false
                    expect(await queryRunner.getCurrentSchema()).to.equal(
                        "public",
                    )
                    expect(await queryRunner.getCurrentDatabase()).to.equal(
                        (dataSource.options as any).databaseId,
                    )
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should clear only the schemas of the data source", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    await queryRunner.createSchema("pgs_other", true)
                    await queryRunner.createTable(
                        new Table({
                            name: "pgs_other.rw_kept",
                            columns: [
                                { name: "id", type: "bigint", isPrimary: true },
                            ],
                        }),
                        true,
                    )

                    await queryRunner.createTable(
                        new Table({
                            name: "rw_cleared",
                            columns: [
                                { name: "id", type: "bigint", isPrimary: true },
                            ],
                        }),
                    )

                    await queryRunner.clearDatabase()

                    // the query runner does not remember the tables dropped
                    await expect(
                        queryRunner.dropTable("rw_cleared"),
                    ).to.be.rejectedWith(TypeORMError, /does not exist/)
                    expect(await queryRunner.hasTable("pgs_account")).to.be
                        .false
                    expect(await queryRunner.hasTable("pgs_other.rw_kept")).to
                        .be.true
                } finally {
                    await queryRunner.dropTable("pgs_other.rw_kept", true)
                    await queryRunner.dropSchema("pgs_other", true)
                    await queryRunner.release()
                }
            }))

        it("should add and drop columns, changing their length and nullability", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    await queryRunner.createTable(
                        new Table({
                            name: "pgs_batch_ddl",
                            columns: [
                                {
                                    name: "id",
                                    type: "bigint",
                                    isPrimary: true,
                                },
                                {
                                    name: "label",
                                    type: "varchar", // an alias of the type changeColumn() is called with
                                    length: "10",
                                    isNullable: true,
                                },
                            ],
                        }),
                    )
                    await queryRunner.addColumn(
                        "pgs_batch_ddl",
                        new TableColumn({
                            name: "extra",
                            type: "bigint",
                            isNullable: false,
                            default: "3",
                        }),
                    )
                    await queryRunner.changeColumn(
                        "pgs_batch_ddl",
                        "label",
                        new TableColumn({
                            name: "label",
                            type: "character varying",
                            length: "40",
                            isNullable: false,
                            default: "'zz'",
                        }),
                    )
                    await (queryRunner as SpannerPostgresQueryRunner).flushDdl()

                    const table = (await queryRunner.getTable("pgs_batch_ddl"))!
                    const label = table.findColumnByName("label")!
                    expect([label.length, label.isNullable]).to.deep.equal([
                        "40",
                        false,
                    ])
                    expect(table.findColumnByName("extra")!.default).to.equal(
                        "3",
                    )

                    await queryRunner.dropColumn("pgs_batch_ddl", "extra")
                    await queryRunner.dropColumn(
                        "pgs_batch_ddl",
                        "not_there",
                        true,
                    )
                    await (queryRunner as SpannerPostgresQueryRunner).flushDdl()
                    expect(
                        await queryRunner.hasColumn("pgs_batch_ddl", "extra"),
                    ).to.be.false
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should drop by name a table whose indexes and foreign keys changed through its table object", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    await queryRunner.createTable(
                        new Table({
                            name: "pgs_obj_parent",
                            columns: [
                                { name: "id", type: "bigint", isPrimary: true },
                            ],
                        }),
                    )
                    const child = new Table({
                        name: "pgs_obj_child",
                        columns: [
                            { name: "id", type: "bigint", isPrimary: true },
                            { name: "parent_id", type: "bigint" },
                            { name: "a", type: "bigint", isNullable: true },
                            { name: "b", type: "bigint", isNullable: true },
                        ],
                        indices: [
                            new TableIndex({
                                name: "pgs_obj_child_b",
                                columnNames: ["b"],
                            }),
                        ],
                        foreignKeys: [
                            new TableForeignKey({
                                name: "pgs_obj_child_old",
                                columnNames: ["parent_id"],
                                referencedTableName: "pgs_obj_parent",
                                referencedColumnNames: ["id"],
                            }),
                        ],
                    })
                    await queryRunner.createTable(child)

                    // the changes go through the table object, not its name
                    await queryRunner.dropForeignKey(child, "pgs_obj_child_old")
                    await queryRunner.createIndex(
                        child,
                        new TableIndex({
                            name: "pgs_obj_child_a",
                            columnNames: ["a"],
                        }),
                    )
                    await queryRunner.createForeignKey(
                        child,
                        new TableForeignKey({
                            name: "pgs_obj_child_parent",
                            columnNames: ["parent_id"],
                            referencedTableName: "pgs_obj_parent",
                            referencedColumnNames: ["id"],
                        }),
                    )
                    await queryRunner.dropIndex(child, "pgs_obj_child_b")
                    await (queryRunner as SpannerPostgresQueryRunner).flushDdl()

                    // Spanner does not drop a table with indexes or foreign keys
                    await queryRunner.dropTable("pgs_obj_child")
                    await queryRunner.dropTable("pgs_obj_parent")
                    await (queryRunner as SpannerPostgresQueryRunner).flushDdl()

                    expect(await queryRunner.hasTable("pgs_obj_child")).to.be
                        .false
                    expect(await queryRunner.hasTable("pgs_obj_parent")).to.be
                        .false
                } finally {
                    await queryRunner.release()
                }
            }))
    })

    describe("what Spanner cannot do", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                enabledDrivers: ["spanner-postgres"],
                entities: [Account],
                schemaCreate: true,
                dropSchema: true,
            })
        })
        after(() => closeTestingConnections(dataSources))

        const forEachDataSource = (
            fn: (dataSource: DataSource) => Promise<any>,
        ) => Promise.all(dataSources.map(fn))

        it("should reject foreign key actions other than NO ACTION and CASCADE", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    for (const action of [
                        { onDelete: "SET NULL" },
                        { onDelete: "RESTRICT" },
                        { onUpdate: "CASCADE" },
                        { deferrable: "INITIALLY DEFERRED" },
                    ]) {
                        await expect(
                            queryRunner.createForeignKey(
                                "pgs_account",
                                new TableForeignKey({
                                    name: "FK_pgs_bad",
                                    columnNames: ["id"],
                                    referencedTableName: "pgs_account",
                                    referencedColumnNames: ["id"],
                                    ...action,
                                }),
                            ),
                        ).to.be.rejectedWith(
                            TypeORMError,
                            /ON DELETE NO ACTION or CASCADE/,
                        )
                    }
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should reject COMMENT ON, which Spanner does not support", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    for (const statement of [
                        "COMMENT ON TABLE pgs_account IS 'x'",
                        "  /* a */ comment on column pgs_account.name is 'x'",
                    ])
                        await expect(
                            queryRunner.query(statement),
                        ).to.be.rejectedWith(
                            TypeORMError,
                            /does not support COMMENT ON/,
                        )
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should compare numeric defaults exactly", () =>
            forEachDataSource(async (dataSource) => {
                const driver = dataSource.driver as SpannerPostgresDriver
                const same = (a: string, b: string) =>
                    driver.compareDefaultValues(a, b)

                // beyond Number.MAX_SAFE_INTEGER
                expect(same("9007199254740992", "9007199254740993")).to.be.false
                expect(same("'9007199254740993'", "9007199254740993")).to.be
                    .true
                expect(same("-9007199254740993", "-9007199254740992")).to.be
                    .false
                // equal values written differently
                expect(same("1.50", "1.5")).to.be.true
                expect(same("01", "1")).to.be.true
                expect(same("-0", "0")).to.be.true
                expect(same("10", "1")).to.be.false
                expect(same("0.1", "0.10000000000000001")).to.be.false
            }))

        it("should compare the strings of a default exactly", () =>
            forEachDataSource(async (dataSource) => {
                const driver = dataSource.driver as SpannerPostgresDriver

                expect(driver.compareDefaultValues("'A'", "'a'")).to.be.false
                expect(driver.compareDefaultValues("'007'", "'7'")).to.be.false
                expect(driver.compareDefaultValues("'1.0'", "'1'")).to.be.false
                expect(driver.compareDefaultValues("LOWER('A')", "lower('A')"))
                    .to.be.true
                expect(driver.compareDefaultValues("LOWER('A')", "lower('a')"))
                    .to.be.false
            }))

        it("should compare the jsonb defaults by content", () =>
            forEachDataSource(async (dataSource) => {
                const driver = dataSource.driver as SpannerPostgresDriver
                const same = (a: string, b: string) =>
                    driver.compareDefaultValues(`'${a}'`, `'${b}'`, "jsonb")

                expect(same('{"b":1,"a":[1,2]}', '{"a": [1, 2], "b": 1}')).to.be
                    .true
                expect(same("[1,2]", "[2, 1]")).to.be.false
                expect(same('{"a":1}', '{"a": 1, "b": null}')).to.be.false
                expect(same('{"a":"X"}', '{"a": "x"}')).to.be.false
                expect(same("null", "{}")).to.be.false
            }))

        it("should reject changes of a column Spanner cannot make", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    await expect(
                        queryRunner.changeColumn(
                            "pgs_account",
                            "big",
                            new TableColumn({
                                name: "big",
                                type: "character varying",
                                length: "5",
                                isNullable: true,
                            }),
                        ),
                    ).to.be.rejectedWith(TypeORMError, /cannot change the type/)
                    await expect(
                        queryRunner.renameColumn("pgs_account", "big", "other"),
                    ).to.be.rejectedWith(TypeORMError, /cannot rename/)
                    await expect(
                        queryRunner.createPrimaryKey("pgs_account", ["name"]),
                    ).to.be.rejectedWith(
                        TypeORMError,
                        /keys of a Spanner table/,
                    )
                    await expect(
                        queryRunner.dropPrimaryKey("pgs_account"),
                    ).to.be.rejectedWith(
                        TypeORMError,
                        /keys of a Spanner table/,
                    )
                    await expect(
                        queryRunner.createTable(
                            new Table({
                                name: "pgs_nopk",
                                columns: [{ name: "id", type: "bigint" }],
                            }),
                        ),
                    ).to.be.rejectedWith(TypeORMError, /requires a primary key/)
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should only accept IS NOT NULL conditions in an index", () =>
            forEachDataSource(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    await expect(
                        queryRunner.createIndex(
                            "pgs_account",
                            new TableIndex({
                                name: "IDX_pgs_account_partial",
                                columnNames: ["big"],
                                where: `"big" > 0`,
                            }),
                        ),
                    ).to.be.rejectedWith(TypeORMError, /IS NOT NULL/)

                    await queryRunner.createIndex(
                        "pgs_account",
                        new TableIndex({
                            name: "IDX_pgs_account_not_null",
                            columnNames: ["big"],
                            where: `"big" IS NOT NULL`,
                        }),
                    )
                    await queryRunner.dropIndex(
                        "pgs_account",
                        "IDX_pgs_account_not_null",
                    )

                    // quoted column names with spaces and quotes
                    const table = new Table({
                        name: "rw_quoted",
                        columns: [
                            { name: "id", type: "bigint", isPrimary: true },
                            {
                                name: "customer name",
                                type: "varchar",
                                length: "20",
                                isNullable: true,
                            },
                            {
                                name: 'say "hi"',
                                type: "varchar",
                                length: "20",
                                isNullable: true,
                            },
                        ],
                    })
                    await queryRunner.createTable(table)
                    await queryRunner.createIndex(
                        table,
                        new TableIndex({
                            name: "IDX_rw_quoted",
                            columnNames: ["customer name", 'say "hi"'],
                            where: `"customer name" IS NOT NULL AND ("say ""hi""" IS NOT NULL)`,
                        }),
                    )
                    await (queryRunner as SpannerPostgresQueryRunner).flushDdl()
                    expect(
                        (await queryRunner.getTable("rw_quoted"))!.indices.map(
                            (index) => index.name,
                        ),
                    ).to.deep.equal(["IDX_rw_quoted"])
                } finally {
                    await queryRunner.release()
                }
            }))

        it("should reject parameters in a DDL statement", () =>
            forEachDataSource(async (dataSource) => {
                await expect(
                    dataSource.query(`CREATE INDEX x ON t (a)`, [1]),
                ).to.be.rejectedWith(TypeORMError, /does not accept parameters/)
            }))

        it("should reject the column types Spanner does not have with a DataTypeNotSupportedError", async () => {
            for (const type of [
                "enum",
                "simple-enum",
                "smallint",
                "int2",
                "json",
                "timestamp",
                "char",
                "interval",
            ]) {
                const Unsupported = new EntitySchema<any>({
                    name: "Unsupported",
                    tableName: "pgs_unsupported",
                    columns: {
                        id: {
                            type: "varchar",
                            length: 36,
                            primary: true,
                        },
                        value: {
                            type: type as any,
                            enum: ["a", "b"],
                            nullable: true,
                        },
                    },
                })
                let created: DataSource[] = []
                try {
                    created = await createTestingConnections({
                        enabledDrivers: ["spanner-postgres"],
                        entities: [Unsupported],
                    })
                } catch (error) {
                    expect(error, type).to.be.instanceOf(
                        DataTypeNotSupportedError,
                    )
                }
                // nothing was created: it failed, or the driver is not enabled
                expect(created, type).to.have.length(0)
                await closeTestingConnections(created)
            }
        })
    })

    describe("query result cache", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                enabledDrivers: ["spanner-postgres"],
                entities: [Account],
                schemaCreate: true,
                dropSchema: true,
                cache: true,
            })
        })
        after(() => closeTestingConnections(dataSources))

        it("should store the cache in a table with a name Spanner accepts", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await using queryRunner = dataSource.createQueryRunner()
                    expect(await queryRunner.hasTable("query_result_cache")).to
                        .be.true

                    const repository = dataSource.getRepository("Account")
                    await repository.save(repository.create({ name: "c" }))
                    const first = await repository.find({ cache: true })
                    const second = await repository.find({ cache: true })
                    expect(first).to.have.length(1)
                    expect(second).to.have.length(1)

                    const cached = await dataSource.query(
                        `SELECT COUNT(*) AS n FROM "query_result_cache"`,
                    )
                    expect(cached[0].n).to.be.greaterThan(0)
                }),
            ))
    })
})
