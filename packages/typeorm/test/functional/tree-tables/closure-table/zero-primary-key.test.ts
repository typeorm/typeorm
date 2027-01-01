import "reflect-metadata"
import { expect } from "chai"
import { Column } from "../../../../../src/decorator/columns/Column"
import { Entity } from "../../../../../src/decorator/entity/Entity"
import { PrimaryColumn } from "../../../../../src/decorator/columns/PrimaryColumn"
import { Tree } from "../../../../../src/decorator/tree/Tree"
import { TreeChildren } from "../../../../../src/decorator/tree/TreeChildren"
import { TreeParent } from "../../../../../src/decorator/tree/TreeParent"
import type { DataSource } from "../../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"

@Entity()
@Tree("closure-table")
class Category {
    @PrimaryColumn()
    id: number

    @Column()
    name: string

    @TreeParent()
    parentCategory: Category

    @TreeChildren()
    childCategories: Category[]
}

describe("tree-tables > closure-table > parent with a primary key of 0", () => {
    let dataSources: DataSource[]
    before(
        async () =>
            (dataSources = await createTestingConnections({
                entities: [Category],
            })),
    )
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should attach a child to a parent whose primary key is 0", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getTreeRepository(Category)

                const parent = await repository.save({ id: 0, name: "parent" })
                const child = await repository.save({
                    id: 1,
                    name: "child",
                    parentCategory: parent,
                })

                expect(child).to.exist

                const descendants = await repository.findDescendants(parent)
                expect(descendants.map((category) => category.id)).to.have
                    .members([0, 1])
            }),
        ))

    it("should move an existing child under a parent whose primary key is 0", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getTreeRepository(Category)

                const parent = await repository.save({ id: 0, name: "parent" })
                const other = await repository.save({ id: 2, name: "other" })
                const child = await repository.save({
                    id: 3,
                    name: "child",
                    parentCategory: other,
                })

                child.parentCategory = parent
                await repository.save(child)

                const ancestors = await repository.findAncestors(child)
                expect(ancestors.map((category) => category.id)).to.have
                    .members([0, 3])
            }),
        ))
})
