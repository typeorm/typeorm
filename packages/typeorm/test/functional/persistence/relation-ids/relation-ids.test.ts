import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Attachment } from "./entity/Attachment"
import { BinaryId } from "./entity/BinaryId"
import { Category } from "./entity/Category"
import { Comment } from "./entity/Comment"
import { Post } from "./entity/Post"
import { Tag } from "./entity/Tag"

// GitHub issue #7927
describe("persistence > relation ids", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Attachment, Category, Comment, Post, Tag],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const prepareData = async ({ manager }: DataSource) => {
        await manager.save(Category, [
            { id: 1, name: "one" },
            { id: 2, name: "two" },
            { id: 3, name: "three" },
        ])
        await manager.save(Tag, [
            { id: 1, code: "orm" },
            { id: 2, code: "sql" },
        ])
        await manager.save(Post, {
            id: 1,
            title: "Hello",
            categories: [{ id: 1 }, { id: 2 }],
            tags: [{ id: 1, code: "orm" }],
            comments: [{ id: 1 }, { id: 2 }],
            attachments: [{ id: 1 }, { id: 2 }],
        })
        await manager.save(Comment, { id: 3 })
        await manager.save(Attachment, { id: 3 })
    }

    const loadPostWithIds = async ({ manager }: DataSource) => {
        const post = await manager.findOneOrFail(Post, {
            where: { id: 1 },
            loadRelationIds: true,
        })
        for (const ids of [post.categories, post.comments, post.attachments])
            (ids as number[]).sort()
        return post
    }

    it("should keep relations which were loaded as ids", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await prepareData(dataSource)

                const post = await loadPostWithIds(dataSource)
                post.title = "Changed"
                await dataSource.manager.save(post)

                expect(await loadPostWithIds(dataSource)).to.deep.equal({
                    id: 1,
                    title: "Changed",
                    categories: [1, 2],
                    tags: ["orm"],
                    comments: [1, 2],
                    attachments: [1, 2],
                })
                expect(await dataSource.manager.count(Attachment)).to.equal(3)
            }),
        ))

    it("should keep relations which were loaded as ids on the inverse side", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await prepareData(dataSource)

                const category = await dataSource.manager.findOneOrFail(
                    Category,
                    { where: { id: 1 }, loadRelationIds: true },
                )
                expect(category.posts).to.deep.equal([1])
                category.name = "changed"
                await dataSource.manager.save(category)

                const post = await loadPostWithIds(dataSource)
                expect(post.categories).to.deep.equal([1, 2])
            }),
        ))

    it("should save changed relation ids", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                // updates of the same transaction run concurrently in Spanner and can get lost
                if (dataSource.driver.options.type === "spanner") return

                await prepareData(dataSource)

                const post = await loadPostWithIds(dataSource)
                post.categories = [2, 3]
                post.tags = ["sql"]
                post.comments = [2, 3]
                post.attachments = [2, 3]
                await dataSource.manager.save(post)

                const saved = await loadPostWithIds(dataSource)
                expect(saved.categories).to.deep.equal([2, 3])
                expect(saved.tags).to.deep.equal(["sql"])
                expect(saved.comments).to.deep.equal([2, 3])
                expect(saved.attachments).to.deep.equal([2, 3])

                // orphaned rows are nullified or deleted
                expect(await dataSource.manager.count(Comment)).to.equal(3)
                expect(await dataSource.manager.count(Attachment)).to.equal(2)
            }),
        ))

    it("should save entities which are not referenced by their primary key", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await prepareData(dataSource)

                const loadPost = () =>
                    dataSource.manager.findOneOrFail(Post, {
                        where: { id: 1 },
                        relations: { tags: true },
                    })

                // nothing changes
                const post = await loadPost()
                await dataSource.manager.save(post)
                expect((await loadPost()).tags).to.deep.equal([
                    { id: 1, code: "orm" },
                ])

                post.tags = [{ id: 2, code: "sql" }]
                await dataSource.manager.save(post)
                expect((await loadPost()).tags).to.deep.equal([
                    { id: 2, code: "sql" },
                ])
            }),
        ))
})

describe("persistence > relation ids > binary ids", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [BinaryId],
            enabledDrivers: ["better-sqlite3", "sqljs"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should keep relations which were loaded as ids", () =>
        Promise.all(
            dataSources.map(async ({ manager }) => {
                const related = await manager.save(BinaryId, {
                    id: Buffer.from([1]),
                    name: "related",
                })
                const id = Buffer.from([2])
                await manager.save(BinaryId, {
                    id,
                    name: "owner",
                    related: [related],
                })

                const owner = await manager.findOneOrFail(BinaryId, {
                    where: { id },
                    loadRelationIds: true,
                })
                owner.name = "changed"
                await manager.save(owner)

                const saved = await manager.findOneOrFail(BinaryId, {
                    where: { id },
                    relations: { related: true },
                })
                expect(saved.name).to.equal("changed")
                expect(saved.related).to.have.length(1)
                expect(await manager.count(BinaryId)).to.equal(2)
            }),
        ))
})
