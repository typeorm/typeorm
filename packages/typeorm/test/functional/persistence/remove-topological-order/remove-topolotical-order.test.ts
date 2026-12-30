import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { Post } from "./entity/Post"
import { Category } from "./entity/Category"
import {
    StiChild,
    StiExtra,
    StiParent,
    StiReferencer,
} from "./entity/StiEntities"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"

describe("persistence > remove-topological-order", function () {
    // -------------------------------------------------------------------------
    // Configuration
    // -------------------------------------------------------------------------

    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            __dirname,
            disabledDrivers: ["spanner"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    // -------------------------------------------------------------------------
    // Specifications
    // -------------------------------------------------------------------------

    it("should remove depend properties in a proper order", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                // insert some data
                const category1 = new Category()
                category1.name = "cat#1"

                const category2 = new Category()
                category2.name = "cat#2"

                const post = new Post()
                post.title = "about post"
                post.categories = [category1, category2]

                // check insertion
                await dataSource.manager.save(post)

                // check deletion
                await dataSource.manager.remove([category2, post, category1])

                // todo: finish test, e.g. check actual queries
            }),
        ))

    it("should remove referencing rows before STI parent and child rows with nullable FKs", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const extra = new StiExtra()
                extra.label = "extra"
                await dataSource.manager.save(extra)

                const parent = new StiParent()
                parent.name = "parent"
                await dataSource.manager.save(parent)

                const child = new StiChild()
                child.name = "child"
                child.extra = extra
                await dataSource.manager.save(child)

                const refToParent = new StiReferencer()
                refToParent.note = "ref-parent"
                refToParent.parent = parent
                await dataSource.manager.save(refToParent)

                await dataSource.manager.remove([parent, child, refToParent])

                expect(await dataSource.manager.count(StiReferencer)).to.equal(
                    0,
                )
                expect(await dataSource.manager.count(StiParent)).to.equal(0)

                const child2 = new StiChild()
                child2.name = "child-2"
                child2.extra = extra
                await dataSource.manager.save(child2)

                const refToChild = new StiReferencer()
                refToChild.note = "ref-child"
                refToChild.parent = child2
                await dataSource.manager.save(refToChild)

                await dataSource.manager.remove([child2, refToChild, extra])

                expect(await dataSource.manager.count(StiReferencer)).to.equal(
                    0,
                )
                expect(await dataSource.manager.count(StiParent)).to.equal(0)
                expect(await dataSource.manager.count(StiExtra)).to.equal(0)
            }),
        ))
})
