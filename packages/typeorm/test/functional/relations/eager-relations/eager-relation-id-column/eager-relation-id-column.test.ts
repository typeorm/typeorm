import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { Category } from "./entity/Category"
import { Supplier } from "./entity/Supplier"

// https://github.com/typeorm/typeorm/issues/4902
describe("relations > eager relations > relation id column", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
            disabledDrivers: ["spanner"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("loads an eager relation when paginating and ordering by its exposed join column", async () => {
        await Promise.all(
            dataSources.map(async (dataSource) => {
                const [first, second] = await dataSource
                    .getRepository(Category)
                    .save([{ name: "first" }, { name: "second" }])
                await dataSource.getRepository(Supplier).save([
                    { name: "b", categoryId: second.id },
                    { name: "a", categoryId: first.id },
                ])

                const suppliers = await dataSource
                    .getRepository(Supplier)
                    .find({
                        order: { categoryId: "ASC" },
                        take: 10,
                        skip: 0,
                    })

                expect(
                    suppliers.map((supplier) => [
                        supplier.name,
                        supplier.category.name,
                    ]),
                ).to.deep.equal([
                    ["a", "first"],
                    ["b", "second"],
                ])
            }),
        )
    })
})
