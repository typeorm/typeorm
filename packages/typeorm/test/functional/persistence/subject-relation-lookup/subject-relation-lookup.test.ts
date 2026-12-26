import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Category } from "./entity/Category"
import { Post } from "./entity/Post"

describe("persistence > subject relation lookup", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Category, Post],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("saves a batch with distinct new related entities", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const categories = Array.from(
                    { length: 40 },
                    (_, index) =>
                        new Category(
                            index + 1,
                            `category ${index + 1}`,
                            new Post(index + 1, `post ${index + 1}`),
                        ),
                )

                await dataSource.manager.save(categories)

                const loaded = await dataSource.getRepository(Category).find({
                    relations: { post: true },
                    order: { id: "ASC" },
                })
                expect(loaded).to.have.length(categories.length)
                loaded.forEach((category, index) => {
                    expect((category.post as Post).id).to.equal(index + 1)
                })
            }),
        ))

    it("saves shared related objects alongside null and direct ID relations", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const sharedPost = new Post(1, "shared")
                await dataSource.manager.save([
                    new Category(1, "first", sharedPost),
                    new Category(2, "second", sharedPost),
                ])

                const byId = new Category(3, "by ID")
                byId.post = sharedPost.id
                const withoutPost = new Category(4, "without post")
                withoutPost.post = null
                await dataSource.manager.save([byId, withoutPost])

                const loaded = await dataSource.getRepository(Category).find({
                    relations: { post: true },
                    order: { id: "ASC" },
                })
                expect(
                    loaded.map((category) => (category.post as Post)?.id),
                ).to.eql([1, 1, 1, undefined])
                expect(loaded[3].post).to.equal(null)
                expect(await dataSource.getRepository(Post).count()).to.equal(1)
            }),
        ))
})
