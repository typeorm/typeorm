import { expect } from "chai"
import "reflect-metadata"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import type { DataSource } from "../../../../../src/data-source/DataSource"
import { Item } from "./entity/Item"
import { Shop } from "./entity/Shop"

describe("relations > load-strategy > query > primary key inside an embedded", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            disabledDrivers: ["spanner"],
            entities: [__dirname + "/entity/*{.js,.ts}"],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    // https://github.com/typeorm/typeorm/issues/13248
    it("should load relations when the select leaves out all or some of the key", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const shop = await dataSource.getRepository(Shop).save({
                    key: { region: 1, number: 2 },
                    name: "shop",
                })
                await dataSource
                    .getRepository(Item)
                    .save({ name: "item", shop })

                const withoutKey = await dataSource.getRepository(Shop).find({
                    select: { name: true, items: { name: true } },
                    relations: { items: true },
                    relationLoadStrategy: "query",
                })
                expect(withoutKey).to.deep.equal([
                    { name: "shop", items: [{ name: "item" }] },
                ])

                const withHalfKey = await dataSource.getRepository(Shop).find({
                    select: { key: { region: true }, items: { name: true } },
                    relations: { items: true },
                    relationLoadStrategy: "query",
                })
                expect(withHalfKey).to.deep.equal([
                    { key: { region: 1 }, items: [{ name: "item" }] },
                ])
            }),
        ))
})
