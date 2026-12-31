import "reflect-metadata"
import { expect } from "chai"
import {
    closeTestingConnections,
    createTestingConnections,
} from "../../utils/test-utils"
import type { DataSource } from "../../../src"
import { Table } from "../../../src"
import { DriverUtils } from "../../../src/driver/DriverUtils"

describe("query runner > drop column", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            disabledDrivers: ["spanner"],
            entities: [__dirname + "/entity/*{.js,.ts}"],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    after(() => closeTestingConnections(dataSources))

    describe("when columns are instances of TableColumn", () => {
        it("should correctly drop column and revert drop", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const queryRunner = dataSource.createQueryRunner()

                    let table = await queryRunner.getTable("post")
                    const idColumn = table!.findColumnByName("id")!
                    const nameColumn = table!.findColumnByName("name")!
                    const versionColumn = table!.findColumnByName("version")!
                    idColumn!.should.be.exist
                    nameColumn!.should.be.exist
                    versionColumn!.should.be.exist

                    // SQLite cannot recreate the table with a check on a removed column.
                    if (
                        dataSource.options.type === "better-sqlite3" ||
                        dataSource.options.type === "node-sqlite"
                    ) {
                        await queryRunner.dropCheckConstraints(
                            table!,
                            table!.checks,
                        )
                    }

                    // In Sqlite 'dropColumns' method is more optimal than 'dropColumn', because it recreate table just once,
                    // without all removed columns. In other drivers it's no difference between these methods, because 'dropColumns'
                    // calls 'dropColumn' method for each removed column.
                    // CockroachDB and Spanner does not support changing pk.
                    if (
                        dataSource.driver.options.type === "cockroachdb" ||
                        dataSource.driver.options.type === "spanner"
                    ) {
                        await queryRunner.dropColumns(table!, [
                            nameColumn,
                            versionColumn,
                        ])
                    } else {
                        await queryRunner.dropColumns(table!, [
                            idColumn,
                            nameColumn,
                            versionColumn,
                        ])
                    }

                    table = await queryRunner.getTable("post")
                    expect(table!.findColumnByName("name")).to.be.undefined
                    expect(table!.findColumnByName("version")).to.be.undefined
                    if (!(
                        dataSource.driver.options.type === "cockroachdb" ||
                        dataSource.driver.options.type === "spanner"
                    ))
                        expect(table!.findColumnByName("id")).to.be.undefined

                    await queryRunner.executeMemoryDownSql()

                    table = await queryRunner.getTable("post")
                    table!.findColumnByName("id")!.should.be.exist
                    table!.findColumnByName("name")!.should.be.exist
                    table!.findColumnByName("version")!.should.be.exist

                    await queryRunner.release()
                }),
            ))
    })

    describe("when columns are strings", () => {
        it("should correctly drop column and revert drop", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const queryRunner = dataSource.createQueryRunner()

                    let table = await queryRunner.getTable("post")
                    const idColumn = table!.findColumnByName("id")!
                    const nameColumn = table!.findColumnByName("name")!
                    const versionColumn = table!.findColumnByName("version")!
                    idColumn!.should.be.exist
                    nameColumn!.should.be.exist
                    versionColumn!.should.be.exist

                    // SQLite cannot recreate the table with a check on a removed column.
                    if (
                        dataSource.options.type === "better-sqlite3" ||
                        dataSource.options.type === "node-sqlite"
                    ) {
                        await queryRunner.dropCheckConstraints(
                            table!,
                            table!.checks,
                        )
                    }

                    // In Sqlite 'dropColumns' method is more optimal than 'dropColumn', because it recreate table just once,
                    // without all removed columns. In other drivers it's no difference between these methods, because 'dropColumns'
                    // calls 'dropColumn' method for each removed column.
                    // CockroachDB does not support changing pk.
                    if (
                        dataSource.driver.options.type === "cockroachdb" ||
                        dataSource.driver.options.type === "spanner"
                    ) {
                        await queryRunner.dropColumns(table!, [
                            "name",
                            "version",
                        ])
                    } else {
                        await queryRunner.dropColumns(table!, [
                            "id",
                            "name",
                            "version",
                        ])
                    }

                    table = await queryRunner.getTable("post")
                    expect(table!.findColumnByName("name")).to.be.undefined
                    expect(table!.findColumnByName("version")).to.be.undefined
                    if (!(
                        dataSource.driver.options.type === "cockroachdb" ||
                        dataSource.driver.options.type === "spanner"
                    ))
                        expect(table!.findColumnByName("id")).to.be.undefined

                    await queryRunner.executeMemoryDownSql()

                    table = await queryRunner.getTable("post")
                    table!.findColumnByName("id")!.should.be.exist
                    table!.findColumnByName("name")!.should.be.exist
                    table!.findColumnByName("version")!.should.be.exist

                    await queryRunner.release()
                }),
            ))
    })

    describe("array modification during iteration", () => {
        it("should drop all columns without skipping any when iterating over array", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    // Skip drivers that don't support dropping multiple columns
                    if (
                        dataSource.driver.options.type === "mongodb" ||
                        dataSource.driver.options.type === "better-sqlite3" ||
                        dataSource.driver.options.type === "capacitor" ||
                        dataSource.driver.options.type === "cordova" ||
                        dataSource.driver.options.type === "react-native" ||
                        dataSource.driver.options.type === "nativescript" ||
                        dataSource.driver.options.type === "expo" ||
                        dataSource.driver.options.type === "sqljs"
                    ) {
                        return
                    }

                    const queryRunner = dataSource.createQueryRunner()

                    // Create test table with multiple columns
                    const table = new Table({
                        name: "test_drop_columns_array",
                        columns: [
                            {
                                name: "id",
                                type: DriverUtils.isSQLiteFamily(
                                    dataSource.driver,
                                )
                                    ? "integer"
                                    : "int",
                                isPrimary: true,
                                isGenerated:
                                    dataSource.driver.options.type !==
                                    "spanner",
                                generationStrategy:
                                    dataSource.driver.options.type !== "spanner"
                                        ? "increment"
                                        : undefined,
                            },
                            {
                                name: "col1",
                                type: "varchar",
                                length: "255",
                            },
                            {
                                name: "col2",
                                type: "varchar",
                                length: "255",
                            },
                            {
                                name: "col3",
                                type: "varchar",
                                length: "255",
                            },
                            {
                                name: "col4",
                                type: "varchar",
                                length: "255",
                            },
                        ],
                    })

                    await queryRunner.createTable(table)

                    // Get the table to ensure it was created correctly
                    const createdTable = await queryRunner.getTable(
                        "test_drop_columns_array",
                    )
                    expect(createdTable!.columns).to.have.length(5) // id + 4 test columns

                    // Drop multiple columns at once - this tests the array modification bug fix
                    const columnsToRemove = ["col1", "col2", "col3", "col4"]
                    await queryRunner.dropColumns(
                        createdTable!,
                        columnsToRemove,
                    )

                    // Verify all columns were dropped (only 'id' should remain)
                    const updatedTable = await queryRunner.getTable(
                        "test_drop_columns_array",
                    )
                    expect(updatedTable!.columns).to.have.length(1)
                    expect(updatedTable!.columns[0].name).to.equal("id")

                    // Clean up
                    await queryRunner.dropTable("test_drop_columns_array")
                    await queryRunner.release()
                }),
            ))
    })

    it("should not throw when dropping non-existent column with ifExists", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                await queryRunner.dropColumn(
                    "post",
                    "non_existent_column",
                    true,
                )
                await queryRunner.release()
            }),
        ))
})
