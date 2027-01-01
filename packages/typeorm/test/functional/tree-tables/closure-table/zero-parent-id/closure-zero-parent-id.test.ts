import "reflect-metadata"
import assert from "node:assert/strict"
import { ZeroCategory } from "./entity/ZeroCategory"
import type { DataSource } from "../../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"

describe("tree-tables > closure-table > parent id zero", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [ZeroCategory],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("attaches a child to a parent whose primary key is zero", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getTreeRepository(ZeroCategory)

                const parent = new ZeroCategory()
                parent.id = 0
                parent.name = "root"
                await repository.save(parent)

                const child = new ZeroCategory()
                child.name = "child"
                child.parent = parent
                await repository.save(child)

                const descendants = await repository.findDescendants(parent)
                assert.equal(descendants.length, 2)
                assert.ok(descendants.some((item) => item.id === 0))
                assert.ok(descendants.some((item) => item.name === "child"))
            }),
        ))
})
