import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../../utils/test-utils"
import { Example } from "./entity/Example"
import { Clothing, SimpleExample } from "./entity/SimpleExample"

describe("schema builder > column type > enum > enum apostrophe escape", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            enabledDrivers: ["mysql"],
            entities: [Example],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should properly escape all apostrophes", () =>
        Promise.all(
            dataSources.map(async (connection) => {
                await connection.driver.createSchemaBuilder().build()
                const sqlInMemory = await connection.driver
                    .createSchemaBuilder()
                    .log()
                expect(sqlInMemory.upQueries.length).to.be.greaterThan(0)
                expect(
                    sqlInMemory.upQueries.some(({ query }) =>
                        query.includes("Men''s and Women''s Clothing"),
                    ),
                ).to.be.true
            }),
        ))
})

describe("schema builder > column type > enum > simple-enum apostrophe escape", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            enabledDrivers: ["better-sqlite3", "sqljs", "mssql"],
            entities: [SimpleExample],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should save and load values with apostrophes", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(SimpleExample)
                for (const clothing of Object.values(Clothing)) {
                    const { id } = await repository.save({ clothing })
                    const loaded = await repository.findOneByOrFail({ id })
                    expect(loaded.clothing).to.equal(clothing)
                }
            }),
        ))

    it("should still reject values that are not in the enum", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(SimpleExample)
                await expect(
                    repository.insert({ clothing: "Men''s" as Clothing }),
                ).to.be.rejected
            }),
        ))

    it("should read the values back without schema changes", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                const table = await queryRunner
                    .getTable("simple_example")
                    .finally(() => queryRunner.release())
                expect(
                    table!.findColumnByName("clothing")!.enum,
                ).to.have.members(Object.values(Clothing))

                const sqlInMemory = await dataSource.driver
                    .createSchemaBuilder()
                    .log()
                expect(sqlInMemory.upQueries).to.be.empty
                expect(sqlInMemory.downQueries).to.be.empty
            }),
        ))
})
