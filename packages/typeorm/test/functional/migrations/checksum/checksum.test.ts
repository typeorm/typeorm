import { expect } from "chai"
import "reflect-metadata"

import type {
    DataSource,
    MigrationInterface,
    QueryRunner,
} from "../../../../src"
import {
    Migration,
    MigrationExecutor,
    Table,
    TableColumn,
} from "../../../../src"
import { MigrationChecksumMismatchError } from "../../../../src/error/MigrationChecksumMismatchError"
import { computeMigrationChecksum } from "../../../../src/migration/MigrationChecksum"
import { PlatformTools } from "../../../../src/platform/PlatformTools"
import { RandomGenerator } from "../../../../src/util/RandomGenerator"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { CreatePost1730000000001 } from "./migration/1730000000001-CreatePost"

// Regression coverage for https://github.com/typeorm/typeorm/issues/3375
describe("migrations > checksum and executedAt metadata", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            enabledDrivers: [
                "better-sqlite3",
                "postgres",
                "mysql",
                "mariadb",
                "mssql",
            ],
            dropSchema: true,
            schemaCreate: false,
            migrations: [__dirname + "/migration/*{.ts,.js}"],
            driverSpecific: {
                migrationsExtraColumns: [
                    {
                        name: "executedBy",
                        type: "varchar",
                        length: "255",
                    },
                    // Case variant of a reserved column — must be ignored.
                    {
                        name: "Checksum",
                        type: "varchar",
                        length: "40",
                    },
                    // Inherited by every object, must not be read as a value.
                    {
                        name: "constructor",
                        type: "varchar",
                        length: "40",
                    },
                ],
            },
        })
    })
    beforeEach(async () => {
        await reloadTestingDatabases(dataSources)
        for (const dataSource of dataSources) {
            setMigrations(dataSource, [new CreatePost1730000000001()])
            setChecksumCheck(dataSource, false)
        }
    })
    after(() => closeTestingConnections(dataSources))

    function setMigrations(
        dataSource: DataSource,
        migrations: MigrationInterface[],
    ) {
        Object.assign(dataSource, { migrations })
    }

    function setChecksumCheck(dataSource: DataSource, enabled: boolean) {
        Object.assign(dataSource.options, { migrationsChecksumCheck: enabled })
    }

    function createMigration(
        up: (queryRunner: QueryRunner) => Promise<unknown>,
        name = "Custom1730000000002",
    ): MigrationInterface {
        return {
            name,
            up: async (queryRunner) => {
                await up(queryRunner)
            },
            down: async () => {},
        }
    }

    /**
     * Executes a migration, then verifies it against another version of it.
     *
     * @param dataSource
     * @param executed
     * @param current
     */
    async function runAndVerify(
        dataSource: DataSource,
        executed: MigrationInterface,
        current: MigrationInterface = executed,
    ) {
        setMigrations(dataSource, [new CreatePost1730000000001(), executed])
        await dataSource.runMigrations({ transaction: "none" })
        setMigrations(dataSource, [new CreatePost1730000000001(), current])
        setChecksumCheck(dataSource, true)
        return dataSource.runMigrations({ transaction: "none" })
    }

    async function getStoredMigration(dataSource: DataSource) {
        const [migration] = await new MigrationExecutor(
            dataSource,
        ).getExecutedMigrations()
        return migration
    }

    const insertPost = (id: string) => (queryRunner: QueryRunner) =>
        queryRunner.query(`INSERT INTO issue3375_post(id) VALUES ('${id}')`)

    async function createLegacyMigrationsTable(
        dataSource: DataSource,
    ): Promise<string> {
        await using queryRunner = dataSource.createQueryRunner()
        const migrationsTable = dataSource.driver.buildTableName(
            dataSource.options.migrationsTableName ?? "migrations",
            dataSource.driver.schema,
            dataSource.driver.database,
        )

        if (await queryRunner.hasTable(migrationsTable)) {
            await queryRunner.dropTable(migrationsTable)
        }

        await queryRunner.createTable(
            new Table({
                name: migrationsTable,
                columns: [
                    {
                        name: "id",
                        type: dataSource.driver.normalizeType({
                            type: dataSource.driver.mappedDataTypes.migrationId,
                        }),
                        isGenerated: true,
                        generationStrategy: "increment",
                        isPrimary: true,
                        isNullable: false,
                    },
                    {
                        name: "timestamp",
                        type: dataSource.driver.normalizeType({
                            type: dataSource.driver.mappedDataTypes
                                .migrationTimestamp,
                        }),
                        isNullable: false,
                    },
                    {
                        name: "name",
                        type: dataSource.driver.normalizeType({
                            type: dataSource.driver.mappedDataTypes
                                .migrationName,
                        }),
                        isNullable: false,
                    },
                ],
            }),
        )
        return migrationsTable
    }

    it("stores executedAt and checksum when a migration runs", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const before = Date.now()
                await dataSource.runMigrations({ transaction: "none" })
                const after = Date.now()

                const rows: Array<Record<string, any>> = await dataSource.query(
                    `SELECT * FROM ${dataSource.driver.escape("migrations")}`,
                )

                expect(rows).to.have.lengthOf(1)
                const checksum = rows[0].checksum ?? rows[0].CHECKSUM
                expect(checksum).to.match(/^[a-f0-9]{64}$/)
                const executedAt = Number(
                    rows[0].executedAt ?? rows[0].executedat,
                )
                expect(executedAt).to.be.at.least(before)
                expect(executedAt).to.be.at.most(after)
            }),
        ))

    it("stores a SHA-256 checksum of the SQL generated by up()", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.runMigrations({ transaction: "none" })

                const rows: Array<Record<string, any>> = await dataSource.query(
                    `SELECT * FROM ${dataSource.driver.escape("migrations")}`,
                )
                const stored = rows[0].checksum ?? rows[0].CHECKSUM
                expect(stored).to.match(/^[a-f0-9]{64}$/)

                setChecksumCheck(dataSource, true)
                await dataSource.runMigrations({ transaction: "none" })
            }),
        ))

    it("persists custom migrationsExtraColumns metadata", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const migration = dataSource
                    .migrations[0] as CreatePost1730000000001
                migration.migrationMetadata = { executedBy: "ci-bot" }

                await dataSource.runMigrations({ transaction: "none" })

                const rows: Array<Record<string, any>> = await dataSource.query(
                    `SELECT * FROM ${dataSource.driver.escape("migrations")}`,
                )
                expect(rows[0].executedBy ?? rows[0].executedby).to.equal(
                    "ci-bot",
                )
                const stored = await getStoredMigration(dataSource)
                expect(stored.metadata).to.include({ executedBy: "ci-bot" })
                expect(
                    Object.entries(stored.metadata!).find(
                        ([name]) => name === "constructor",
                    ),
                ).to.deep.equal(["constructor", null])
            }),
        ))

    it("adds missing columns on an existing migrations table", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const migrationsTable =
                    await createLegacyMigrationsTable(dataSource)

                await dataSource.runMigrations({ transaction: "none" })

                await using inspectRunner = dataSource.createQueryRunner()
                const table = await inspectRunner.getTable(migrationsTable)
                expect(table?.findColumnByName("executedAt")).to.not.equal(
                    undefined,
                )
                expect(table?.findColumnByName("checksum")).to.not.equal(
                    undefined,
                )
                expect(table?.findColumnByName("executedBy")).to.not.equal(
                    undefined,
                )
                // Reserved name variants must not create a second checksum column.
                expect(
                    table?.columns.filter(
                        (column) => column.name.toLowerCase() === "checksum",
                    ),
                ).to.have.lengthOf(1)
            }),
        ))

    it("upgrades a legacy migrations table when insertMigration is used directly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const migrationsTable =
                    await createLegacyMigrationsTable(dataSource)

                const instance = new CreatePost1730000000001()
                const migration = new Migration(
                    undefined,
                    1730000000001,
                    "CreatePost1730000000001",
                    instance,
                )
                const executor = new MigrationExecutor(dataSource)
                await executor.insertMigration(migration)

                await using inspectRunner = dataSource.createQueryRunner()
                const table = await inspectRunner.getTable(migrationsTable)
                expect(table?.findColumnByName("executedAt")).to.not.equal(
                    undefined,
                )
                expect(table?.findColumnByName("checksum")).to.not.equal(
                    undefined,
                )

                const rows: Array<Record<string, any>> = await dataSource.query(
                    `SELECT * FROM ${dataSource.driver.escape("migrations")}`,
                )
                expect(rows).to.have.lengthOf(1)
                // insertMigration() records the row only; it does not run up().
                const checksum = rows[0].checksum ?? rows[0].CHECKSUM
                expect(checksum == null || checksum === "").to.equal(true)
            }),
        ))

    it("re-upgrades a migrations table recreated with the legacy schema", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const executor = new MigrationExecutor(dataSource)
                const migration = new Migration(
                    undefined,
                    1730000000001,
                    "CreatePost1730000000001",
                    new CreatePost1730000000001(),
                )

                await createLegacyMigrationsTable(dataSource)
                await executor.insertMigration(migration)

                const migrationsTable =
                    await createLegacyMigrationsTable(dataSource)
                await executor.insertMigration(migration)

                await using inspectRunner = dataSource.createQueryRunner()
                const table = await inspectRunner.getTable(migrationsTable)
                expect(table?.findColumnByName("executedAt")).to.not.equal(
                    undefined,
                )
                expect(table?.findColumnByName("checksum")).to.not.equal(
                    undefined,
                )
                expect(table?.findColumnByName("executedBy")).to.not.equal(
                    undefined,
                )
            }),
        ))

    it("does not fail checksum check by default when source still matches", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.runMigrations({ transaction: "none" })
                await dataSource.runMigrations({ transaction: "none" })
            }),
        ))

    it("throws when checksum check is enabled and a stored checksum no longer matches", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.runMigrations({ transaction: "none" })

                const fakeChecksum = "a".repeat(64)
                await dataSource.query(
                    `UPDATE ${dataSource.driver.escape(
                        "migrations",
                    )} SET ${dataSource.driver.escape(
                        "checksum",
                    )} = '${fakeChecksum}'`,
                )

                setChecksumCheck(dataSource, true)

                try {
                    await dataSource.runMigrations({ transaction: "none" })
                    expect.fail("expected MigrationChecksumMismatchError")
                } catch (error) {
                    expect(error).to.be.instanceOf(
                        MigrationChecksumMismatchError,
                    )
                    const mismatch = error as MigrationChecksumMismatchError
                    expect(mismatch.storedChecksum).to.equal(fakeChecksum)
                    expect(mismatch.currentChecksum).to.match(/^[a-f0-9]{64}$/)
                    expect(mismatch.currentSql).to.be.a("string")
                    expect(mismatch.message).to.include(fakeChecksum)
                    expect(mismatch.message).to.include(
                        mismatch.currentChecksum,
                    )
                }
            }),
        ))

    it("does not alter a legacy migrations table when listing migrations", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const migrationsTable =
                    await createLegacyMigrationsTable(dataSource)

                expect(await dataSource.showMigrations()).to.equal(true)

                await using inspectRunner = dataSource.createQueryRunner()
                const table = await inspectRunner.getTable(migrationsTable)
                expect(table?.columns).to.have.lengthOf(3)
            }),
        ))

    it("detects changed SQL", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await expect(
                    runAndVerify(
                        dataSource,
                        createMigration(insertPost("1")),
                        createMigration(insertPost("2")),
                    ),
                ).to.be.rejectedWith(MigrationChecksumMismatchError)
            }),
        ))

    it("does not write to the database during verification", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                // would fail with a duplicate key if executed twice
                await runAndVerify(dataSource, createMigration(insertPost("1")))
            }),
        ))

    it("ignores bound values, line endings and transaction control", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                let run = 0
                await runAndVerify(
                    dataSource,
                    createMigration(async (queryRunner) => {
                        run++
                        await queryRunner.manager
                            .createQueryBuilder()
                            .delete()
                            .from("issue3375_post")
                            .where("id = :id", { id: `${Date.now()}-${run}` })
                            .execute()
                        await queryRunner.query(
                            run === 1
                                ? "DELETE FROM issue3375_post\r\nWHERE id = '1'"
                                : "DELETE FROM issue3375_post\nWHERE id = '1'",
                        )
                        await queryRunner.startTransaction()
                        await queryRunner.commitTransaction()
                    }),
                )
                expect(run).to.equal(2)
            }),
        ))

    it("does not store a checksum when the SQL can depend on the database", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const migration = createMigration(async (queryRunner) => {
                    await queryRunner.addColumn(
                        "issue3375_post",
                        new TableColumn({
                            name: "title",
                            type: "varchar",
                            length: "10",
                            isNullable: true,
                        }),
                    )
                    await queryRunner.dropColumn("issue3375_post", "title")
                })

                await runAndVerify(dataSource, migration)

                const stored = await getStoredMigration(dataSource)
                expect(stored.name).to.equal("Custom1730000000002")
                expect(stored.checksum).to.equal(undefined)
            }),
        ))

    it("does not reach the database through the data source during verification", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                let run = 0
                await runAndVerify(
                    dataSource,
                    createMigration(async (queryRunner) => {
                        run++
                        if (run === 1) return
                        await queryRunner.dataSource.query(
                            "DROP TABLE issue3375_post",
                        )
                    }),
                )

                expect(run).to.equal(2)
                await using queryRunner = dataSource.createQueryRunner()
                expect(await queryRunner.hasTable("issue3375_post")).to.equal(
                    true,
                )
            }),
        ))

    it("leaves the SQL memory of the given query runner untouched", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.runMigrations()
                setChecksumCheck(dataSource, true)

                await using queryRunner = dataSource.createQueryRunner()
                queryRunner.clearSqlMemory()
                await new MigrationExecutor(
                    dataSource,
                    queryRunner,
                ).executePendingMigrations()

                expect(queryRunner.getMemorySql().upQueries).to.be.empty
            }),
        ))

    it("does not store a checksum when a write returns rows", () =>
        Promise.all(
            dataSources
                .filter(
                    (dataSource) =>
                        dataSource.driver.isReturningSqlSupported("insert") &&
                        dataSource.options.type !== "mssql",
                )
                .map(async (dataSource) => {
                    await runAndVerify(
                        dataSource,
                        createMigration(async (queryRunner) => {
                            const rows = await queryRunner.query(
                                "INSERT INTO issue3375_post(id) VALUES ('1') RETURNING id",
                            )
                            if (rows.length > 0) {
                                await insertPost("2")(queryRunner)
                            }
                        }),
                    )
                    const stored = await getStoredMigration(dataSource)
                    expect(stored.checksum).to.equal(undefined)
                }),
        ))

    for (const transaction of ["all", "each", "none"] as const) {
        it(`verifies with the transaction state of mode "${transaction}"`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const states: boolean[][] = []
                    const migration = createMigration(async (queryRunner) => {
                        const before = queryRunner.isTransactionActive
                        await queryRunner.startTransaction()
                        const during = queryRunner.isTransactionActive
                        await queryRunner.commitTransaction()
                        states.push([
                            before,
                            during,
                            queryRunner.isTransactionActive,
                        ])
                        await insertPost(String(before))(queryRunner)
                    })
                    await dataSource.runMigrations({ transaction: "none" })
                    setMigrations(dataSource, [
                        new CreatePost1730000000001(),
                        migration,
                    ])
                    await dataSource.runMigrations({ transaction })
                    setChecksumCheck(dataSource, true)
                    await dataSource.runMigrations({ transaction })

                    const active = transaction !== "none"
                    expect(states).to.deep.equal([
                        [active, true, active],
                        [active, true, active],
                    ])
                }),
            ))
    }

    it("rejects an executed migration that was renamed", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await expect(
                    runAndVerify(
                        dataSource,
                        createMigration(insertPost("1")),
                        createMigration(
                            insertPost("1"),
                            "Renamed1730000000002",
                        ),
                    ),
                ).to.be.rejectedWith("was renamed to")
            }),
        ))

    it("distinguishes one query from two", () => {
        expect(computeMigrationChecksum("Name", ["a\nb"])).to.not.equal(
            computeMigrationChecksum("Name", ["a", "b"]),
        )
    })

    it("computes the same SHA-256 digest with and without node:crypto", () => {
        for (const input of [
            "",
            "abc",
            "é漢😀",
            "a".repeat(55),
            "a".repeat(64),
        ]) {
            expect(RandomGenerator.sha256(input)).to.equal(
                PlatformTools.sha256(input),
            )
        }
    })
})

describe("migrations > custom metadata on MongoDB", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            enabledDrivers: ["mongodb"],
            dropSchema: true,
            driverSpecific: {
                migrationsExtraColumns: [
                    { name: "executedBy", type: "varchar" },
                ],
            },
        })
    })
    after(() => closeTestingConnections(dataSources))

    it("returns the stored metadata without a checksum", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const migration: MigrationInterface = {
                    name: "Custom1730000000002",
                    migrationMetadata: { executedBy: "ci-bot" },
                    up: async () => {},
                    down: async () => {},
                }
                Object.assign(dataSource, { migrations: [migration] })
                await dataSource.runMigrations({ transaction: "none" })

                const [stored] = await new MigrationExecutor(
                    dataSource,
                ).getExecutedMigrations()
                expect(stored.name).to.equal("Custom1730000000002")
                expect(stored.metadata).to.deep.equal({ executedBy: "ci-bot" })
                expect(stored.executedAt).to.be.a("number")
                expect(stored.checksum).to.equal(null)
            }),
        ))
})
