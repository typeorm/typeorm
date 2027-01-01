import "reflect-metadata"
import { expect } from "chai"
import sinon from "sinon"
import type { DataSource } from "../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { Category } from "./entity/Category"
import { Post } from "./entity/Post"

describe("relations > lazy relations > create", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Category, Post],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(async () => {
        await reloadTestingDatabases(dataSources)
        for (const dataSource of dataSources) {
            Category.useDataSource(dataSource)
            Post.useDataSource(dataSource)
            await dataSource.manager.save(Category, { id: 1, name: "Category" })
            await dataSource.manager.save(Post, {
                id: 1,
                title: "Post",
                categoryId: 1,
            })
        }
    })
    afterEach(() => sinon.restore())
    after(() => closeTestingConnections(dataSources))

    it("should copy an entity without loading its relations", async () => {
        for (const dataSource of dataSources) {
            Post.useDataSource(dataSource)
            const post = await dataSource.manager.findOneByOrFail(Post, {
                id: 1,
            })
            const load = sinon
                .stub(dataSource.relationLoader, "load")
                .resolves([])

            const copy = Post.create(post)

            expect(copy).to.be.instanceOf(Post)
            expect(copy).not.to.equal(post)
            expect(copy.title).to.equal(post.title)
            expect(copy.categoryId).to.equal(post.categoryId)
            expect(load.called).to.be.false
        }
    })

    it("should copy a loaded relation without loading its inverse", async () => {
        for (const dataSource of dataSources) {
            const post = await dataSource.manager.findOneByOrFail(Post, {
                id: 1,
            })
            const category = await post.category
            const load = sinon
                .stub(dataSource.relationLoader, "load")
                .resolves([])

            const copy = dataSource.manager.create(Post, post)

            expect((await copy.category).name).to.equal(category.name)
            expect(load.called).to.be.false
        }
    })

    it("should still copy explicitly supplied lazy relation values", async () => {
        for (const dataSource of dataSources) {
            const load = sinon
                .stub(dataSource.relationLoader, "load")
                .resolves([])
            const copy = dataSource.manager.create(Category, {
                id: 1,
                name: "Category",
                posts: [{ id: 1, title: "Post", categoryId: 1 }] as any,
            })

            const posts = await copy.posts
            expect(posts).to.have.lengthOf(1)
            expect(posts[0]).to.be.instanceOf(Post)
            expect(posts[0].title).to.equal("Post")
            expect(load.called).to.be.false
        }
    })
})
