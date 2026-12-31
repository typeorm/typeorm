import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { Category } from "./entity/Category"

// https://github.com/typeorm/typeorm/issues/13264
describe("tree tables > closure-table > zero primary key", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Category],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const descendantIds = async (dataSource: DataSource, id: number) => {
        const repository = dataSource.getTreeRepository(Category)
        const category = await repository.findOneByOrFail({ id })
        const descendants = await repository.findDescendants(category)
        return descendants.map((descendant) => descendant.id)
    }

    it("should attach a new child to a parent whose key is 0", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getTreeRepository(Category)
                const parent = await repository.save({ id: 0, name: "zero" })
                await repository.save({ id: 1, name: "child", parent })

                expect(await descendantIds(dataSource, 0)).to.have.members([
                    0, 1,
                ])
            }),
        ))

    it("should move a child to and from a parent whose key is 0", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getTreeRepository(Category)
                const zero = await repository.save({ id: 0, name: "zero" })
                const one = await repository.save({ id: 1, name: "one" })
                const child = await repository.save({
                    id: 2,
                    name: "child",
                    parent: one,
                })

                child.parent = zero
                await repository.save(child)
                expect(await descendantIds(dataSource, 0)).to.have.members([
                    0, 2,
                ])
                expect(await descendantIds(dataSource, 1)).to.have.members([1])

                child.parent = one
                await repository.save(child)
                expect(await descendantIds(dataSource, 0)).to.have.members([0])
                expect(await descendantIds(dataSource, 1)).to.have.members([
                    1, 2,
                ])
            }),
        ))
})
