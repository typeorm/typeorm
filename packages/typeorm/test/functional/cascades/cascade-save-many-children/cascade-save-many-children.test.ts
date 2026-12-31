import "reflect-metadata"
import { expect } from "chai"
import sinon from "sinon"
import { EntitySchema } from "../../../../src"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { EntityMetadata } from "../../../../src/metadata/EntityMetadata"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"

interface Order {
    id: number
    items: Item[]
}

interface Item {
    id: number
    order?: Order
}

const OrderSchema = new EntitySchema<Order>({
    name: "Order",
    columns: {
        id: { type: Number, primary: true },
    },
    relations: {
        items: {
            type: "one-to-many",
            target: "Item",
            inverseSide: "order",
            cascade: true,
        },
    },
})

const ItemSchema = new EntitySchema<Item>({
    name: "Item",
    columns: {
        id: { type: Number, primary: true },
    },
    relations: {
        order: {
            type: "many-to-one",
            target: "Order",
            inverseSide: "items",
        },
    },
})

describe("cascades > save scales linearly with many children (#13226)", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [OrderSchema, ItemSchema],
            enabledDrivers: ["better-sqlite3"],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("does not compare each cascaded child against every existing subject", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const itemCount = 500
                let nextId = 1
                const items = Array.from({ length: itemCount }, () => ({
                    id: nextId++,
                }))
                const orderId = nextId

                const compareEntitiesSpy = sinon.spy(
                    EntityMetadata.prototype,
                    "compareEntities",
                )
                try {
                    await dataSource.manager.save("Order", {
                        id: orderId,
                        items,
                    })

                    expect(compareEntitiesSpy.callCount).to.be.at.most(
                        itemCount * 2,
                    )
                } finally {
                    compareEntitiesSpy.restore()
                }

                const savedOrder =
                    await dataSource.manager.findOneOrFail<Order>("Order", {
                        where: { id: orderId },
                        relations: { items: true },
                    })
                expect(savedOrder.items).to.have.length(itemCount)
            }),
        ))
})
