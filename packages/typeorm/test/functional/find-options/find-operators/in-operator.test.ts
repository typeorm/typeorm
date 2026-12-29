import "reflect-metadata"
import "../../../utils/test-setup"
import { expect } from "chai"
import type { DataSource } from "../../../../src"
import { In, Raw, TypeORMError } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Item } from "./entity/Item"

describe("find options > find operators > In", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            __dirname,
            disabledDrivers: ["spanner"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    async function prepareData(dataSource: DataSource) {
        await dataSource.manager.save(
            [1, 2, 3, 4].map((id) =>
                Object.assign(new Item(), { id, name: `Item #${id}` }),
            ),
        )
    }

    const notAList: [string, unknown][] = [
        ["a string", "12"],
        ["null", null],
        ["undefined", undefined],
        ["a number", 12],
        ["a plain object", { id: 1 }],
        ["a Set", new Set([1, 2])],
        ["a Map", new Map()],
        ["a Buffer", Buffer.from("12")],
        ["a String object", new String("12")],
    ]

    for (const [description, value] of notAList) {
        it(`should throw when the value is ${description}`, () => {
            expect(() => In(value as any)).to.throw(
                TypeORMError,
                "In() expects an array of values",
            )
        })
    }

    it("should find entities by a list of values", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await prepareData(dataSource)

                const items = await dataSource.getRepository(Item).find({
                    where: { id: In([1, 2]) },
                    order: { id: "ASC" },
                })
                expect(items.map((item) => item.id)).to.eql([1, 2])
            }),
        ))

    it("should accept a FindOperator as the value", () => {
        expect(() => In(Raw(() => "(3, 4)"))).not.to.throw()
    })
})
