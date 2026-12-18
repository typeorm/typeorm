import { expect } from "chai"
import "reflect-metadata"

import type { DataSource } from "../../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { User } from "./entity/User"

// GitHub issue #13188
describe("schema builder > idempotency > uuid default", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [User],
            enabledDrivers: ["postgres"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should not want to execute migrations twice", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const sqlInMemory = await dataSource.driver
                    .createSchemaBuilder()
                    .log()
                expect(sqlInMemory.upQueries).to.eql([])
            }),
        ))

    it("should set the custom default instead of dropping it", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.query(
                    `ALTER TABLE "user" ALTER COLUMN "id" DROP DEFAULT`,
                )

                const sqlInMemory = await dataSource.driver
                    .createSchemaBuilder()
                    .log()
                expect(sqlInMemory.upQueries.map(({ query }) => query)).to.eql([
                    `ALTER TABLE "user" ALTER COLUMN "id" SET DEFAULT uuid_generate_v1mc()`,
                ])
                expect(
                    sqlInMemory.downQueries.map(({ query }) => query),
                ).to.eql([`ALTER TABLE "user" ALTER COLUMN "id" DROP DEFAULT`])
            }),
        ))

    it("should restore the old default when reverting", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.query(
                    `ALTER TABLE "user" ALTER COLUMN "id" SET DEFAULT uuid_nil()`,
                )

                const sqlInMemory = await dataSource.driver
                    .createSchemaBuilder()
                    .log()
                expect(sqlInMemory.upQueries.map(({ query }) => query)).to.eql([
                    `ALTER TABLE "user" ALTER COLUMN "id" SET DEFAULT uuid_generate_v1mc()`,
                ])
                expect(
                    sqlInMemory.downQueries.map(({ query }) => query),
                ).to.eql([
                    `ALTER TABLE "user" ALTER COLUMN "id" SET DEFAULT uuid_nil()`,
                ])
            }),
        ))

    it("should replace a built-in uuid generator with the custom default", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.query(
                    `ALTER TABLE "user" ALTER COLUMN "id" SET DEFAULT uuid_generate_v4()`,
                )

                const sqlInMemory = await dataSource.driver
                    .createSchemaBuilder()
                    .log()
                expect(sqlInMemory.upQueries.map(({ query }) => query)).to.eql([
                    `ALTER TABLE "user" ALTER COLUMN "id" SET DEFAULT uuid_generate_v1mc()`,
                ])
                expect(
                    sqlInMemory.downQueries.map(({ query }) => query),
                ).to.eql([
                    `ALTER TABLE "user" ALTER COLUMN "id" SET DEFAULT uuid_generate_v4()`,
                ])
            }),
        ))
})
