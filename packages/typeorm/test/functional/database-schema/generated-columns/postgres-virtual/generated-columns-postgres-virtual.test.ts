import "reflect-metadata"
import { expect } from "chai"
import { DataSource, TableColumn } from "../../../../../src"
import { DriverUtils } from "../../../../../src/driver/DriverUtils"
import {
    closeTestingConnections,
    reloadTestingDatabases,
    setupTestingConnections,
} from "../../../../utils/test-utils"
import { Post } from "./entity/Post"
import type { PostgresQueryRunner } from "../../../../../src/driver/postgres/PostgresQueryRunner"

describe("database schema > generated columns > postgres virtual", () => {
    const dataSources: DataSource[] = []
    before(async function () {
        for (const options of setupTestingConnections({
            enabledDrivers: ["postgres"],
        })) {
            const probe = await new DataSource(options).initialize()
            const supported = DriverUtils.isReleaseVersionOrGreater(
                probe.driver,
                "18.0",
            )
            await probe.destroy()
            if (supported) {
                dataSources.push(
                    await new DataSource({
                        ...options,
                        entities: [Post],
                        dropSchema: true,
                        synchronize: true,
                    }).initialize(),
                )
            }
        }
        if (!dataSources.length) this.skip()
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("creates, reads, and updates virtual columns without schema drift", async () => {
        for (const dataSource of dataSources) {
            const repository = dataSource.getRepository(Post)
            const post = await repository.save({ value: 3 })
            expect(
                await repository.findOneByOrFail({ id: post.id }),
            ).to.include({ doubled: 6, incremented: 4 })
            await repository.update(post.id, { value: 5 })
            expect(
                await repository.findOneByOrFail({ id: post.id }),
            ).to.include({ doubled: 10, incremented: 6 })
            await using runner = dataSource.createQueryRunner()
            const table = (await runner.getTable("post"))!
            expect(table.findColumnByName("doubled")).to.include({
                generatedType: "VIRTUAL",
                asExpression: `"value" * 2`,
            })
            expect(
                (await dataSource.driver.createSchemaBuilder().log()).upQueries,
            ).to.be.empty
        }
    })

    it("changes expressions in place and keeps the query runner cache current", async () => {
        for (const dataSource of dataSources) {
            await dataSource.getRepository(Post).save({ value: 3 })
            await using runner = dataSource.createQueryRunner()
            const table = (await runner.getTable("post"))!
            const original = table.findColumnByName("doubled")!
            const changed = original.clone()
            changed.asExpression = '"value" * 3'
            const [{ attnum }] = await runner.query(
                `SELECT attnum FROM pg_attribute WHERE attrelid = 'post'::regclass AND attname = 'doubled'`,
            )
            await runner.changeColumn("post", "doubled", changed)
            expect(
                (
                    runner as PostgresQueryRunner
                ).loadedTables[0].findColumnByName("doubled")!.asExpression,
            ).to.equal(changed.asExpression)
            const next = changed.clone()
            next.asExpression = '"value" * 4'
            await runner.changeColumn("post", "doubled", next)
            expect(
                (await runner.query(`SELECT doubled FROM post`))[0].doubled,
            ).to.equal(12)
            expect(
                (
                    await runner.query(
                        `SELECT attnum FROM pg_attribute WHERE attrelid = 'post'::regclass AND attname = 'doubled'`,
                    )
                )[0].attnum,
            ).to.equal(attnum)
            await runner.executeMemoryDownSql()
            expect(
                (await runner.getTable("post"))!.findColumnByName("doubled")!
                    .asExpression,
            ).to.equal(original.asExpression)
            expect(
                (await runner.query(`SELECT doubled FROM post`))[0].doubled,
            ).to.equal(6)
        }
    })

    it("rejects conversion with a dependent view before modifying the table", async () => {
        for (const dataSource of dataSources) {
            await using runner = dataSource.createQueryRunner()
            let table = (await runner.getTable("post"))!
            const stored = table.findColumnByName("doubled")!.clone()
            stored.generatedType = "STORED"
            await runner.changeColumn(table, "doubled", stored)
            await runner.query(
                `CREATE VIEW generated_view AS SELECT doubled FROM post`,
            )
            try {
                table = (await runner.getTable("post"))!
                const virtual = stored.clone()
                virtual.generatedType = "VIRTUAL"
                await expect(
                    runner.changeColumn(table, "doubled", virtual),
                ).to.be.rejectedWith("because a view depends on it")
                expect(
                    (await runner.getTable("post"))!.findColumnByName(
                        "doubled",
                    )!.generatedType,
                ).to.equal("STORED")
                await runner.query(`SELECT doubled FROM generated_view`)
            } finally {
                await runner.query(`DROP VIEW generated_view`)
            }
        }
    })

    for (const operation of [
        "add",
        "drop",
        "rename",
        "expression",
        "stored",
        "normal",
        "table",
    ] as const) {
        it(`supports ${operation} and rollback for virtual columns`, async () => {
            for (const dataSource of dataSources) {
                await dataSource.getRepository(Post).save({ value: 3 })
                await using runner = dataSource.createQueryRunner()
                const table = (await runner.getTable("post"))!
                const column = table.findColumnByName("doubled")!
                const changed = column.clone()
                if (operation === "add") {
                    await runner.addColumn(
                        table,
                        new TableColumn({
                            name: "extra",
                            type: "integer",
                            generatedType: "VIRTUAL",
                            asExpression: `"value" * 3`,
                        }),
                    )
                } else if (operation === "drop") {
                    await runner.dropColumn(table, column)
                } else if (operation === "rename") {
                    await runner.renameColumn(table, column, "renamed")
                } else if (operation === "table") {
                    await runner.renameTable(table, "renamed_post")
                } else {
                    if (operation === "expression")
                        changed.asExpression = `"value" * 3`
                    if (operation === "stored") changed.generatedType = "STORED"
                    if (operation === "normal") {
                        changed.generatedType = undefined
                        changed.asExpression = undefined
                    }
                    await runner.changeColumn(table, column, changed)
                    expect(
                        (await runner.query(`SELECT "doubled" FROM "post"`))[0]
                            .doubled,
                    ).to.equal(operation === "expression" ? 9 : 6)
                }
                const changedTable = (await runner.getTable(
                    operation === "table" ? "renamed_post" : "post",
                ))!
                if (operation === "add") {
                    expect(changedTable.findColumnByName("extra")).to.include({
                        generatedType: "VIRTUAL",
                        asExpression: '"value" * 3',
                    })
                } else if (operation === "drop") {
                    expect(changedTable.findColumnByName("doubled")).to.be
                        .undefined
                } else if (operation === "rename") {
                    expect(changedTable.findColumnByName("renamed")).to.include(
                        {
                            generatedType: "VIRTUAL",
                            asExpression: '"value" * 2',
                        },
                    )
                } else if (operation === "table") {
                    expect(changedTable.findColumnByName("doubled")).to.include(
                        {
                            generatedType: "VIRTUAL",
                            asExpression: '"value" * 2',
                        },
                    )
                } else {
                    const actual = changedTable.findColumnByName("doubled")!
                    expect(actual.generatedType).to.equal(changed.generatedType)
                    expect(actual.asExpression).to.equal(changed.asExpression)
                }
                await runner.executeMemoryDownSql()
                const restored = (await runner.getTable("post"))!
                expect(restored.findColumnByName("doubled")).to.include({
                    generatedType: "VIRTUAL",
                    asExpression: `"value" * 2`,
                })
                expect(
                    (await dataSource.driver.createSchemaBuilder().log())
                        .upQueries,
                ).to.be.empty
            }
        })
    }
})
