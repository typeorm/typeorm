import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Comment } from "./entity/Comment"
import { Post } from "./entity/Post"
import { Product } from "./entity/Product"
import { User } from "./entity/User"
import { PostSubscriber } from "./subscriber/PostSubscriber"

// GitHub issue #9155
describe("entity-listeners > soft-remove", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Comment, Post, User],
            subscribers: [PostSubscriber],
            disabledDrivers: ["spanner"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const createPost = async (dataSource: DataSource) => {
        const user = await dataSource.manager.save(
            dataSource.manager.create(User, { name: "Timber" }),
        )
        const post = await dataSource.manager.save(
            dataSource.manager.create(Post, {
                title: "Hello",
                status: "published",
                history: ["published"],
                slug: "hello",
                comments: [{ status: "published" }],
            }),
        )
        return { user, post }
    }

    const findPost = (dataSource: DataSource) =>
        dataSource.manager.findOneOrFail(Post, {
            where: { title: "Hello" },
            relations: { comments: true, deletedBy: true, owner: true },
            withDeleted: true,
        })

    it("should save changes made before an entity is soft-removed", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { post, user } = await createPost(dataSource)
                post.currentUser = user
                await dataSource.manager.softRemove(post)

                const saved = await findPost(dataSource)
                expect(saved.status).to.equal("soft-removed")
                expect(saved.history).to.deep.equal([
                    "published",
                    "soft-removed",
                ])
                expect(saved.deletedBy).to.deep.equal(user)
                expect(saved.reason).to.equal("spam")
                expect(saved.deletedAt).to.be.instanceOf(Date)
                expect(saved.comments[0].status).to.equal("soft-removed")
                expect(saved.comments[0].deletedAt).to.be.instanceOf(Date)
            }),
        ))

    it("should save changes made before an entity is recovered", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { post, user } = await createPost(dataSource)
                post.currentUser = user
                await dataSource.manager.softRemove(post)
                await dataSource.manager.recover(post)

                const saved = await findPost(dataSource)
                expect(saved.status).to.equal("recovered")
                expect(saved.history).to.deep.equal([
                    "published",
                    "soft-removed",
                    "recovered",
                ])
                expect(saved.deletedBy).to.equal(null)
                expect(saved.reason).to.equal(null)
                expect(saved.deletedAt).to.equal(null)
                expect(saved.comments[0].status).to.equal("recovered")
                expect(saved.comments[0].deletedAt).to.equal(null)
            }),
        ))

    it("should keep the special columns of the entity up to date", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { post, user } = await createPost(dataSource)
                post.currentUser = user

                await dataSource.manager.softRemove(post)
                let saved = await findPost(dataSource)
                expect(saved.version).to.equal(2)
                expect(post.version).to.equal(2)
                expect(post.deletedAt).to.deep.equal(saved.deletedAt)
                expect(post.updatedAt).to.deep.equal(saved.updatedAt)

                await dataSource.manager.recover(post)
                saved = await findPost(dataSource)
                expect(saved.version).to.equal(3)
                expect(post.version).to.equal(3)
                expect(post.deletedAt).to.equal(null)
                expect(post.updatedAt).to.deep.equal(saved.updatedAt)
            }),
        ))

    it("should not save changes to columns which cannot be updated", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { post, user } = await createPost(dataSource)
                post.currentUser = user
                await dataSource.manager.softRemove(post)

                expect((await findPost(dataSource)).slug).to.equal("hello")
            }),
        ))

    it("should not save changes made before softRemove and recover are called", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { post, user } = await createPost(dataSource)
                post.title = "Changed"
                post.history.push("changed")
                await dataSource.manager.softRemove(post)
                await dataSource.manager.recover(post)

                let saved = await findPost(dataSource)
                expect(saved.title).to.equal("Hello")
                expect(saved.history).to.deep.equal(["published"])

                // the listener changes the history again, but not the title
                post.currentUser = user
                await dataSource.manager.softRemove(post)

                saved = await findPost(dataSource)
                expect(saved.title).to.equal("Hello")
                expect(saved.history).to.deep.equal([
                    "published",
                    "changed",
                    "soft-removed",
                ])
            }),
        ))

    it("should save values which are changed in place", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { post, user } = await createPost(dataSource)
                const owner = await dataSource.manager.save(
                    dataSource.manager.create(User, { name: "Umed" }),
                )

                // these are not saved, but the listener changes the same objects
                post.expiresAt = new Date(2020, 5, 15)
                post.owner = owner
                post.currentUser = user
                await dataSource.manager.softRemove(post)

                const saved = await findPost(dataSource)
                expect(saved.expiresAt?.getFullYear()).to.equal(2030)
                expect(saved.owner).to.deep.equal(user)
            }),
        ))

    it("should not change entities which are already soft-removed", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { post, user } = await createPost(dataSource)
                await dataSource.manager.softRemove(post)
                post.currentUser = user
                await dataSource.manager.softRemove(post)

                const saved = await findPost(dataSource)
                expect(saved.status).to.equal("published")
                expect(saved.deletedBy).to.equal(null)
                expect(saved.version).to.equal(2)
            }),
        ))

    it("should not save anything if listeners are disabled", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { post, user } = await createPost(dataSource)
                post.currentUser = user
                post.title = "Changed"
                await dataSource.manager.softRemove(post, { listeners: false })

                const saved = await findPost(dataSource)
                expect(saved.status).to.equal("published")
                expect(saved.reason).to.equal(null)
                expect(saved.deletedAt).to.be.instanceOf(Date)
            }),
        ))
})

describe("entity-listeners > soft-remove > computed columns", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Product],
            enabledDrivers: ["mariadb", "mysql", "postgres"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should ignore changes to computed columns", () =>
        Promise.all(
            dataSources.map(async ({ manager }) => {
                await manager.insert(Product, { id: 1, price: 1 })
                await manager.softRemove(
                    await manager.findOneByOrFail(Product, { id: 1 }),
                )

                const saved = await manager.findOneOrFail(Product, {
                    where: { id: 1 },
                    withDeleted: true,
                })
                expect(saved.deletedAt).to.be.instanceOf(Date)
                expect(saved.price).to.equal(5)
                expect(saved.total).to.equal(10)
            }),
        ))
})
