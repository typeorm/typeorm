import "reflect-metadata"
import type { DataSource } from "../../../../../src"
import { TableColumn } from "../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { expect } from "chai"

describe("database schema > generated columns > sqlite", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
            enabledDrivers: ["better-sqlite3"],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should not generate queries when no model changes", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const sqlInMemory = await dataSource.driver
                    .createSchemaBuilder()
                    .log()

                sqlInMemory.upQueries.length.should.be.equal(0)
                sqlInMemory.downQueries.length.should.be.equal(0)
            }),
        ))

    // Regression for #13174
    it("should preserve generated columns when renaming their input without metadata", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()
                await queryRunner.query(
                    `INSERT INTO post (title, useTitle, firstName, lastName)
                     VALUES ('Post', 0, 'Ada', 'Lovelace')`,
                )
                const [metadata] = await queryRunner.getTables([
                    "typeorm_metadata",
                ])
                await queryRunner.dropTable(metadata)
                await queryRunner.renameColumn(
                    "post",
                    "firstName",
                    "oldFirstName",
                )
                const plan = await dataSource.driver.createSchemaBuilder().log()

                await expect(
                    queryRunner.renameTable("post", "article"),
                ).to.be.rejectedWith("without metadata for generated column")
                expect(await queryRunner.hasTable("post")).to.be.true

                await queryRunner.createTable(metadata)
                for (const step of plan.upQueries) {
                    await queryRunner.query(step.query, step.parameters)
                }
                expect(
                    await queryRunner.query(
                        "SELECT firstName, storedFullName FROM post",
                    ),
                ).to.deep.equal([
                    { firstName: "Ada", storedFullName: "Ada Lovelace" },
                ])

                for (const step of plan.downQueries.reverse()) {
                    await queryRunner.query(step.query, step.parameters)
                }
                await queryRunner.query(
                    "UPDATE post SET oldFirstName = 'Augusta'",
                )
                expect(
                    await queryRunner.query("SELECT virtualFullName FROM post"),
                ).to.deep.equal([{ virtualFullName: "Augusta Lovelace" }])
            }),
        ))

    it("should preserve generated expressions when renaming inside a migration's SQL transaction", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()
                await queryRunner.dropTable("post")
                await queryRunner.query(`CREATE TABLE post (
                    label text,
                    size integer AS (length(label)) VIRTUAL,
                    storedFullName text AS (upper(label) || ' label') STORED
                )`)
                await queryRunner.query("BEGIN")
                await queryRunner.query(
                    "INSERT INTO post (label) VALUES ('old')",
                )

                await queryRunner.query(`INSERT INTO typeorm_metadata ("type", "table", "name", "value")
                    VALUES ('GENERATED_COLUMN', 'post', 'size', 'length(label)')`)
                const [post] = await queryRunner.getTables(["post"])
                await queryRunner.renameColumn(post, "label", "title")
                await queryRunner.query("COMMIT")
                expect(
                    await queryRunner.query(
                        `SELECT value FROM typeorm_metadata WHERE "table" = 'post'`,
                    ),
                ).to.deep.equal([{ value: 'length("title")' }])
                await queryRunner.query("UPDATE post SET title = 'new'")
                expect(
                    await queryRunner.query("SELECT * FROM post"),
                ).to.deep.equal([
                    { title: "new", size: 3, storedFullName: "NEW label" },
                ])
            }),
        ))

    it("should preserve a concurrent column rename when one fails", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()
                await queryRunner.query(
                    `DELETE FROM typeorm_metadata WHERE "table" = 'post' AND "name" = 'virtualFullName'`,
                )
                const [post] = await queryRunner.getTables(["post"])
                await Promise.all([
                    expect(
                        queryRunner.renameColumn(post, "firstName", "lastName"),
                    ).to.be.rejectedWith("duplicate column name"),
                    queryRunner.renameColumn(post, "title", "subject"),
                ])
                expect(await queryRunner.hasColumn(post, "subject")).to.be.true
            }),
        ))

    it("should restore each table definition when reverting changes without metadata", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()
                await queryRunner.dropTable("typeorm_metadata")
                await queryRunner.query(`CREATE TABLE item (
                    postId integer REFERENCES post(id),
                    qty integer,
                    label text NOT NULL AS (printf('%d) item', qty)) STORED
                )`)
                await queryRunner.query("INSERT INTO item (qty) VALUES (4)")
                const [item] = await queryRunner.getTables(["item"])

                queryRunner.enableSqlMemory()
                try {
                    await queryRunner.dropForeignKeys(item, item.foreignKeys)
                    await queryRunner.renameColumn(item, "postId", "parentId")
                    await queryRunner.addColumn(
                        item,
                        new TableColumn({
                            name: "note",
                            type: "text",
                            isNullable: true,
                        }),
                    )
                    await queryRunner.dropColumn(item, "label")

                    await queryRunner.executeMemoryUpSql()
                    expect(
                        await queryRunner.query("SELECT * FROM item"),
                    ).to.deep.equal([{ parentId: null, qty: 4, note: null }])
                    await queryRunner.executeMemoryDownSql()
                } finally {
                    queryRunner.disableSqlMemory()
                }
                await queryRunner.query("UPDATE item SET qty = 5")
                expect(
                    await queryRunner.query("SELECT * FROM item"),
                ).to.deep.equal([{ postId: null, qty: 5, label: "5) item" }])
            }),
        ))

    it("should create table with generated columns", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()
                const table = await queryRunner.getTable("post")
                const virtualFullName =
                    table!.findColumnByName("virtualFullName")!
                const storedFullName =
                    table!.findColumnByName("storedFullName")!
                const name = table!.findColumnByName("name")!

                virtualFullName.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )
                virtualFullName.generatedType!.should.be.equal("VIRTUAL")
                storedFullName.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )
                storedFullName.generatedType!.should.be.equal("STORED")

                name.asExpression!.should.be.equal(`"firstName" || "lastName"`)
                name.generatedType!.should.be.equal("STORED")
            }),
        ))

    it("should add generated column and revert add", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()

                let table = await queryRunner.getTable("post")

                let storedColumn = new TableColumn({
                    name: "storedColumn",
                    type: "varchar",
                    length: "200",
                    generatedType: "STORED",
                    asExpression: "firstName || lastName",
                })

                let virtualColumn = new TableColumn({
                    name: "virtualColumn",
                    type: "varchar",
                    length: "200",
                    generatedType: "VIRTUAL",
                    asExpression: "firstName || lastName",
                })

                await queryRunner.addColumn(table!, storedColumn)
                await queryRunner.addColumn(table!, virtualColumn)

                table = await queryRunner.getTable("post")

                storedColumn = table!.findColumnByName("storedColumn")!
                storedColumn.should.be.exist
                storedColumn!.generatedType!.should.be.equal("STORED")
                storedColumn!.asExpression!.should.be.equal(
                    "firstName || lastName",
                )

                virtualColumn = table!.findColumnByName("virtualColumn")!
                virtualColumn.should.be.exist
                virtualColumn!.generatedType!.should.be.equal("VIRTUAL")
                virtualColumn!.asExpression!.should.be.equal(
                    "firstName || lastName",
                )

                // revert changes
                await queryRunner.executeMemoryDownSql()

                table = await queryRunner.getTable("post")
                expect(table!.findColumnByName("storedColumn")).to.be.undefined
                expect(table!.findColumnByName("virtualColumn")).to.be.undefined

                const metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'post' AND "name" IN ('storedColumn', 'virtualColumn')`,
                )
                metadataRecords.length.should.be.equal(0)
            }),
        ))

    it("should drop generated column and revert drop", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()

                let table = await queryRunner.getTable("post")
                await queryRunner.dropColumn(table!, "storedFullName")
                await queryRunner.dropColumn(table!, "virtualFullName")

                table = await queryRunner.getTable("post")
                expect(table!.findColumnByName("storedFullName")).to.be
                    .undefined
                expect(table!.findColumnByName("virtualFullName")).to.be
                    .undefined

                const metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'post' AND "name" IN ('storedFullName', 'virtualFullName')`,
                )
                metadataRecords.length.should.be.equal(0)

                // revert changes
                await queryRunner.executeMemoryDownSql()

                table = await queryRunner.getTable("post")

                const storedFullName =
                    table!.findColumnByName("storedFullName")!
                storedFullName.should.be.exist
                storedFullName!.generatedType!.should.be.equal("STORED")
                storedFullName!.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )

                const virtualFullName =
                    table!.findColumnByName("virtualFullName")!
                virtualFullName.should.be.exist
                virtualFullName!.generatedType!.should.be.equal("VIRTUAL")
                virtualFullName!.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )
            }),
        ))

    it("should change generated column and revert change", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()

                let table = await queryRunner.getTable("post")

                let storedFullName = table!.findColumnByName("storedFullName")!
                const changedStoredFullName = storedFullName.clone()
                changedStoredFullName.asExpression = `'Mr. ' || "firstName" || ' ' || "lastName"`

                let name = table!.findColumnByName("name")!
                const changedName = name.clone()
                changedName.generatedType = undefined
                changedName.asExpression = undefined

                await queryRunner.changeColumns(table!, [
                    {
                        oldColumn: storedFullName,
                        newColumn: changedStoredFullName,
                    },
                    { oldColumn: name, newColumn: changedName },
                ])

                table = await queryRunner.getTable("post")

                storedFullName = table!.findColumnByName("storedFullName")!
                storedFullName!.asExpression!.should.be.equal(
                    `'Mr. ' || "firstName" || ' ' || "lastName"`,
                )

                name = table!.findColumnByName("name")!
                expect(name!.generatedType).to.be.undefined
                expect(name!.asExpression).to.be.undefined

                const metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'post' AND "name" = 'name'`,
                )
                metadataRecords.length.should.be.equal(0)

                // revert changes
                await queryRunner.executeMemoryDownSql()

                table = await queryRunner.getTable("post")

                storedFullName = table!.findColumnByName("storedFullName")!
                storedFullName!.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )

                name = table!.findColumnByName("name")!
                name.generatedType!.should.be.equal("STORED")
                name.asExpression!.should.be.equal(`"firstName" || "lastName"`)
            }),
        ))

    it("should rename generated column and revert rename", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()

                let table = await queryRunner.getTable("post")

                await queryRunner.renameColumn(
                    table!,
                    "storedFullName",
                    "fullName",
                )

                table = await queryRunner.getTable("post")

                let storedFullName = table!.findColumnByName("fullName")!
                storedFullName.generatedType!.should.be.equal("STORED")
                storedFullName.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )

                // check if generated column records updated in typeorm_metadata table
                let metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'post' AND "name" = 'storedFullName'`,
                )
                metadataRecords.length.should.be.equal(0)

                metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'post' AND "name" = 'fullName'`,
                )
                metadataRecords.length.should.be.equal(1)

                // revert changes
                await queryRunner.executeMemoryDownSql()

                table = await queryRunner.getTable("post")

                storedFullName = table!.findColumnByName("storedFullName")!
                storedFullName.generatedType!.should.be.equal("STORED")
                storedFullName.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )
            }),
        ))
    it("should rename table with generated columns and revert rename", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()

                let table = await queryRunner.getTable("post")

                await queryRunner.renameTable(table!, "renamedPost")

                table = await queryRunner.getTable("renamedPost")
                let storedFullName = table!.findColumnByName("storedFullName")!
                storedFullName.generatedType!.should.be.equal("STORED")
                storedFullName.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )

                // check if generated column records updated in typeorm_metadata table
                let metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'post' AND "name" = 'storedFullName'`,
                )
                metadataRecords.length.should.be.equal(0)

                metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'renamedPost' AND "name" = 'storedFullName'`,
                )
                metadataRecords.length.should.be.equal(1)

                // revert changes
                await queryRunner.executeMemoryDownSql()

                table = await queryRunner.getTable("post")
                storedFullName = table!.findColumnByName("storedFullName")!
                storedFullName.generatedType!.should.be.equal("STORED")
                storedFullName.asExpression!.should.be.equal(
                    `"firstName" || ' ' || "lastName"`,
                )
            }),
        ))

    it("should remove data from 'typeorm_metadata' when table dropped", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()
                const table = await queryRunner.getTable("post")
                const generatedColumns = table!.columns.filter(
                    (it) => it.generatedType,
                )

                await queryRunner.dropTable(table!)

                let metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'post'`,
                )
                metadataRecords.length.should.be.equal(0)

                // revert changes
                await queryRunner.executeMemoryDownSql()

                metadataRecords = await queryRunner.query(
                    `SELECT * FROM "typeorm_metadata" WHERE "table" = 'post'`,
                )
                metadataRecords.length.should.be.equal(generatedColumns.length)
            }),
        ))
})
