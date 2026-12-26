import "reflect-metadata"
import { expect } from "chai"
import type {
    DatabaseType,
    DataSource,
    ObjectLiteral,
} from "../../../../../../src"
import { Table } from "../../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
} from "../../../../../utils/test-utils"
import { CharNote } from "./entity/CharNote"
import { DeclaredCharNote } from "./entity/DeclaredCharNote"
import { DeclaredNote } from "./entity/DeclaredNote"
import { DefaultedNote } from "./entity/DefaultedNote"
import { NullableNote } from "./entity/NullableNote"
import { RequiredNote } from "./entity/RequiredNote"
import { ShortNote } from "./entity/ShortNote"

type NoteEntity = new () => ObjectLiteral

const drivers: DatabaseType[] = [
    "cockroachdb",
    "mariadb",
    "mssql",
    "mysql",
    "oracle",
    "postgres",
    "sap",
]

const connect = (
    entity: NoteEntity,
    enabledDrivers = drivers,
): Promise<DataSource[]> =>
    createTestingConnections({
        entities: [entity],
        enabledDrivers,
        schemaCreate: false,
        dropSchema: true,
    })

const tableUnderOldName = (
    dataSource: DataSource,
    entity: NoteEntity,
): Table => {
    const table = Table.create(
        dataSource.getMetadata(entity),
        dataSource.driver,
    )
    table.findColumnByName("title")!.name = "heading"
    return table
}

const createWithRow = async (
    dataSource: DataSource,
    table: Table,
    value = "kept",
): Promise<string> => {
    const escape = (name: string) => dataSource.driver.escape(name)
    const queryRunner = dataSource.createQueryRunner()
    try {
        await queryRunner.dropTable(table, true)
        await queryRunner.createTable(table)
        await queryRunner.query(
            `INSERT INTO ${escape(table.name)} (${escape("id")}, ${escape("heading")}) VALUES (1, '${value}')`,
        )
    } finally {
        await queryRunner.release()
    }
    return table.name
}

const titleOf = async (
    dataSource: DataSource,
    tableName: string,
    id: number,
): Promise<unknown> => {
    const escape = (name: string) => dataSource.driver.escape(name)
    const rows = await dataSource.query(
        `SELECT ${escape("title")} AS ${escape("title")} FROM ${escape(tableName)} WHERE ${escape("id")} = ${id}`,
    )
    return rows[0]?.title
}

const reloadedTitleLength = async (
    dataSource: DataSource,
    tableName: string,
): Promise<string | undefined> => {
    const queryRunner = dataSource.createQueryRunner()
    try {
        const table = await queryRunner.getTable(tableName)
        return table?.findColumnByName("title")?.length
    } finally {
        await queryRunner.release()
    }
}

// https://github.com/typeorm/typeorm/issues/13162
describe("schema builder > column > rename > column with default length", () => {
    // TypeORM's SAP HANA driver rejects an explicit length on char columns.
    const withoutSap = drivers.filter((driver) => driver !== "sap")
    const renamedOnly: [string, NoteEntity, string, DatabaseType[]][] = [
        ["nullable column", NullableNote, "kept", drivers],
        ["required column", RequiredNote, "kept", drivers],
        ["column with a length of 255", DeclaredNote, "kept", drivers],
        ["char column", CharNote, "k", drivers],
        ["char column with a length of 1", DeclaredCharNote, "k", withoutSap],
    ]
    for (const [name, entity, value, enabledDrivers] of renamedOnly) {
        describe(name, () => {
            let dataSources: DataSource[]
            before(async () => {
                dataSources = await connect(entity, enabledDrivers)
            })
            after(() => closeTestingConnections(dataSources))

            it("should only rename the column and keep its value", () =>
                Promise.all(
                    dataSources.map(async (dataSource) => {
                        const tableName = await createWithRow(
                            dataSource,
                            tableUnderOldName(dataSource, entity),
                            value,
                        )

                        const planned = await dataSource.driver
                            .createSchemaBuilder()
                            .log()
                        const upQueries = planned.upQueries.map(
                            (query) => query.query,
                        )
                        const downQueries = planned.downQueries.map(
                            (query) => query.query,
                        )
                        await dataSource.synchronize()

                        expect(upQueries).to.have.length(1)
                        expect(upQueries[0]).to.match(/heading\b.*\btitle\b/)
                        expect(downQueries).to.have.length(1)
                        expect(downQueries[0]).to.match(/title\b.*\bheading\b/)

                        expect(
                            await titleOf(dataSource, tableName, 1),
                        ).to.equal(value)
                    }),
                ))
        })
    }

    describe("renamed column with a new default", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await connect(DefaultedNote)
        })
        after(() => closeTestingConnections(dataSources))

        it("should keep the stored value and apply the new default", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const table = tableUnderOldName(dataSource, DefaultedNote)
                    table.findColumnByName("heading")!.default = undefined
                    const tableName = await createWithRow(dataSource, table)

                    await dataSource.synchronize()
                    const escape = (name: string) =>
                        dataSource.driver.escape(name)
                    await dataSource.query(
                        `INSERT INTO ${escape(tableName)} (${escape("id")}) VALUES (2)`,
                    )

                    expect(await titleOf(dataSource, tableName, 1)).to.equal(
                        "kept",
                    )
                    expect(await titleOf(dataSource, tableName, 2)).to.equal(
                        "fresh",
                    )
                }),
            ))
    })

    describe("renamed column with a shorter length", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await connect(ShortNote)
        })
        after(() => closeTestingConnections(dataSources))

        it("should still change the length", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const table = tableUnderOldName(dataSource, ShortNote)
                    table.findColumnByName("heading")!.length = ""
                    const tableName = await createWithRow(dataSource, table)

                    await dataSource.synchronize()

                    expect(
                        await reloadedTitleLength(dataSource, tableName),
                    ).to.equal("64")
                }),
            ))
    })

    describe("renamed column with a longer length", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await connect(DeclaredNote)
        })
        after(() => closeTestingConnections(dataSources))

        it("should still change the length", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const table = tableUnderOldName(dataSource, DeclaredNote)
                    table.findColumnByName("heading")!.length = "100"
                    const tableName = await createWithRow(dataSource, table)

                    await dataSource.synchronize()

                    expect(
                        await reloadedTitleLength(dataSource, tableName),
                    ).to.equal("255")
                }),
            ))
    })
})
