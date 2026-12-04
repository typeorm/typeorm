import "reflect-metadata"
import { expect } from "chai"
import sinon from "sinon"
import {
    EntitySchema,
    type EntitySubscriberInterface,
    type RemoveEvent,
} from "../../../../src"
import type { DataSource } from "../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Category } from "./entity/Category"
import { Post } from "./entity/Post"
import { Tag } from "./entity/Tag"

interface PlainNote {
    id?: number
    body: string
}

const PlainNoteSchema = new EntitySchema<PlainNote>({
    name: "plain_note",
    columns: {
        id: {
            type: Number,
            primary: true,
            generated: true,
        },
        body: {
            type: String,
        },
    },
})

describe("persistence > unit of work", function () {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}", PlainNoteSchema],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should not write to the database when persist() is called before flush()", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const post = new Post()
                post.title = "Staged Post"

                uow.persist(post)

                const count = await dataSource.manager.count(Post)
                expect(count).to.equal(0)
            }),
        ))

    it("should not delete from the database when remove() is called before flush()", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const post = new Post()
                post.title = "Existing Post"
                await dataSource.manager.save(post)

                const uow = dataSource.createUnitOfWork()
                uow.remove(post)

                const count = await dataSource.manager.count(Post)
                expect(count).to.equal(1)
            }),
        ))

    it("should persist staged entities when flush() is called", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const post = new Post()
                post.title = "Flushed Post"

                uow.persist(post)
                await uow.flush()

                const saved = await dataSource.manager.findOneBy(Post, {
                    id: post.id,
                })
                expect(saved).to.not.be.null
                expect(saved!.title).to.equal("Flushed Post")
            }),
        ))

    it("should process multiple staged inserts, updates, and removes in a single flush()", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const existingToUpdate = new Post()
                existingToUpdate.title = "Before Update"
                const existingToRemove = new Post()
                existingToRemove.title = "To Remove"
                await dataSource.manager.save([
                    existingToUpdate,
                    existingToRemove,
                ])

                const uow = dataSource.createUnitOfWork()
                const newPost = new Post()
                newPost.title = "New Post"
                existingToUpdate.title = "After Update"

                uow.persist(newPost)
                uow.persist(existingToUpdate)
                uow.remove(existingToRemove)
                await uow.flush()

                const posts = await dataSource.manager.find(Post, {
                    order: { id: "ASC" },
                })
                expect(posts.map((p) => p.title)).to.deep.equal([
                    "After Update",
                    "New Post",
                ])
            }),
        ))

    it("should discard pending operations when clear() is called", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const existing = new Post()
                existing.title = "Keep Me"
                await dataSource.manager.save(existing)

                const uow = dataSource.createUnitOfWork()
                const staged = new Post()
                staged.title = "Discard Me"

                uow.persist(staged)
                uow.remove(existing)
                uow.clear()
                await uow.flush()

                const posts = await dataSource.manager.find(Post)
                expect(posts).to.have.lengthOf(1)
                expect(posts[0].title).to.equal("Keep Me")
            }),
        ))

    it("should safely do nothing on empty flush()", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const createQueryRunnerSpy = sinon.spy(
                    dataSource,
                    "createQueryRunner",
                )
                try {
                    await uow.flush()
                    expect(createQueryRunnerSpy.called).to.be.false
                } finally {
                    createQueryRunnerSpy.restore()
                }
            }),
        ))

    it("should keep pending operations and roll back when flush() fails", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const validPost = new Post()
                validPost.title = "Valid Post"

                // Missing required `title` causes a NOT NULL constraint error.
                const invalidPost = new Post()

                uow.persist(validPost)
                uow.persist(invalidPost)

                let error: unknown
                try {
                    await uow.flush()
                } catch (err) {
                    error = err
                }
                expect(error).to.exist

                // Transaction rolled back: validPost was not written.
                expect(await dataSource.manager.count(Post)).to.equal(0)

                // Pending operations were not discarded; fixing invalidPost allows retry.
                invalidPost.title = "Fixed Post"
                await uow.flush()

                const posts = await dataSource.manager.find(Post, {
                    order: { id: "ASC" },
                })
                expect(posts.map((p) => p.title)).to.deep.equal([
                    "Valid Post",
                    "Fixed Post",
                ])
            }),
        ))

    it("should deduplicate repeated persist() and remove() calls for the same entity", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const post = new Post()
                post.title = "Once"

                uow.persist(post)
                uow.persist(post)
                await uow.flush()

                expect(await dataSource.manager.count(Post)).to.equal(1)

                uow.remove(post)
                uow.remove(post)
                await uow.flush()

                expect(await dataSource.manager.count(Post)).to.equal(0)
            }),
        ))

    it("should resolve persist/remove conflicts using last-write-wins", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const post1 = new Post()
                post1.title = "Initially Saved 1"
                const post2 = new Post()
                post2.title = "Initially Saved 2"
                await dataSource.manager.save([post1, post2])

                const uow = dataSource.createUnitOfWork()

                // persist -> remove: post1 should be removed
                post1.title = "Updated Then Removed"
                uow.persist(post1)
                uow.remove(post1)

                // remove -> persist: post2 should be updated/kept
                post2.title = "Removed Then Persisted"
                uow.remove(post2)
                uow.persist(post2)

                await uow.flush()

                const posts = await dataSource.manager.find(Post)
                expect(posts).to.have.lengthOf(1)
                expect(posts[0].id).to.equal(post2.id)
                expect(posts[0].title).to.equal("Removed Then Persisted")
            }),
        ))

    it("should preserve cascade and relation behavior on flush()", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const category = new Category()
                category.name = "Tech"

                const post = new Post()
                post.title = "TypeORM UoW"
                post.category = category

                uow.persist(post)
                await uow.flush()

                const savedPost = await dataSource.manager.findOne(Post, {
                    where: { id: post.id },
                    relations: { category: true },
                })
                expect(savedPost).to.not.be.null
                expect(savedPost!.category).to.not.be.undefined
                expect(savedPost!.category!.name).to.equal("Tech")
            }),
        ))

    it("should work inside a transaction-scoped EntityManager without nested transactions", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.transaction(async (transactionalManager) => {
                    const uow = transactionalManager.createUnitOfWork()
                    const post = new Post()
                    post.title = "Inside Tx"
                    uow.persist(post)
                    await uow.flush()

                    // Visible inside the same transaction
                    const inTx = await transactionalManager.findOneBy(Post, {
                        title: "Inside Tx",
                    })
                    expect(inTx).to.not.be.null
                })

                const committed = await dataSource.manager.findOneBy(Post, {
                    title: "Inside Tx",
                })
                expect(committed).to.not.be.null

                // Outer transaction rollback must also roll back flushed UoW operations
                try {
                    await dataSource.transaction(
                        async (transactionalManager) => {
                            const uow = transactionalManager.createUnitOfWork()
                            const post = new Post()
                            post.title = "Rolled Back Tx"
                            uow.persist(post)
                            await uow.flush()

                            throw new Error("Force outer rollback")
                        },
                    )
                } catch {
                    // expected
                }

                const rolledBack = await dataSource.manager.findOneBy(Post, {
                    title: "Rolled Back Tx",
                })
                expect(rolledBack).to.be.null
            }),
        ))

    it("should handle deleting an explicitly removed entity reached via save cascade", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const tag = new Tag()
                tag.name = "CascadeTag"
                const post = new Post()
                post.title = "Tagged Post"
                post.tags = [tag]
                await dataSource.manager.save(post)

                // Reload post with tag, and load tag without relation properties
                const loadedPost = await dataSource.manager.findOneOrFail(
                    Post,
                    {
                        where: { id: post.id },
                        relations: { tags: true },
                    },
                )
                const loadedTag = await dataSource.manager.findOneByOrFail(
                    Tag,
                    { id: tag.id },
                )

                const uow = dataSource.createUnitOfWork()
                loadedPost.title = "Updated Tagged Post"
                uow.persist(loadedPost)
                uow.remove(loadedTag)

                await uow.flush()

                expect(await dataSource.manager.findOneBy(Tag, { id: tag.id }))
                    .to.be.null
            }),
        ))

    it("should preserve operations staged during flush() and reject concurrent flush()", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const firstPost = new Post()
                firstPost.title = "First"
                const listenerPost = new Post()
                listenerPost.title = "Staged In Listener"

                let stagedDuringFlush = false
                const subscriber: EntitySubscriberInterface<Post> = {
                    listenTo: () => Post,
                    afterInsert() {
                        if (!stagedDuringFlush) {
                            stagedDuringFlush = true
                            uow.persist(listenerPost)
                        }
                    },
                }
                dataSource.subscribers.push(subscriber)

                try {
                    uow.persist(firstPost)
                    const flushPromise = uow.flush()

                    let concurrentError: unknown
                    try {
                        await uow.flush()
                    } catch (err) {
                        concurrentError = err
                    }
                    expect(concurrentError).to.exist

                    await flushPromise

                    // listenerPost was staged during flush, so it should remain pending until next flush
                    expect(await dataSource.manager.count(Post)).to.equal(1)

                    await uow.flush()
                    expect(await dataSource.manager.count(Post)).to.equal(2)
                } finally {
                    const idx = dataSource.subscribers.indexOf(subscriber)
                    if (idx !== -1) dataSource.subscribers.splice(idx, 1)
                }
            }),
        ))

    it("should restore removed entity primary keys on failed flush() so retry succeeds", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const post = new Post()
                post.title = "Retry Delete"
                await dataSource.manager.save(post)
                const originalId = post.id

                let shouldFail = true
                const subscriber: EntitySubscriberInterface<Post> = {
                    listenTo: () => Post,
                    afterRemove(_event: RemoveEvent<Post>) {
                        if (shouldFail) {
                            shouldFail = false
                            throw new Error("AfterRemove failure")
                        }
                    },
                }
                dataSource.subscribers.push(subscriber)

                try {
                    const uow = dataSource.createUnitOfWork()
                    uow.remove(post)

                    let err: unknown
                    try {
                        await uow.flush()
                    } catch (e) {
                        err = e
                    }
                    expect(err).to.exist
                    expect(post.id).to.equal(originalId)
                    expect(await dataSource.manager.count(Post)).to.equal(1)

                    // Retry succeeds
                    await uow.flush()
                    expect(await dataSource.manager.count(Post)).to.equal(0)
                } finally {
                    const idx = dataSource.subscribers.indexOf(subscriber)
                    if (idx !== -1) dataSource.subscribers.splice(idx, 1)
                }
            }),
        ))

    it("should restore generated primary keys on rolled-back inserts so retry inserts rather than updates", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const stagedPost = new Post()
                stagedPost.title = "Retried Insert"

                let shouldFail = true
                const subscriber: EntitySubscriberInterface<Post> = {
                    listenTo: () => Post,
                    afterInsert() {
                        if (shouldFail) {
                            shouldFail = false
                            throw new Error("AfterInsert failure")
                        }
                    },
                }
                dataSource.subscribers.push(subscriber)

                try {
                    const uow = dataSource.createUnitOfWork()
                    uow.persist(stagedPost)

                    let err: unknown
                    try {
                        await uow.flush()
                    } catch (e) {
                        err = e
                    }
                    expect(err).to.exist
                    expect(stagedPost.id).to.be.undefined

                    // Another insert acquires id = 1 in the meantime
                    const otherPost = new Post()
                    otherPost.title = "Other Post"
                    await dataSource.manager.save(otherPost)

                    // Retrying uow.flush() should insert stagedPost as a new row, not overwrite otherPost
                    await uow.flush()

                    const posts = await dataSource.manager.find(Post, {
                        order: { id: "ASC" },
                    })
                    expect(posts).to.have.lengthOf(2)
                    expect(posts.map((p) => p.title)).to.deep.equal([
                        "Other Post",
                        "Retried Insert",
                    ])
                } finally {
                    const idx = dataSource.subscribers.indexOf(subscriber)
                    if (idx !== -1) dataSource.subscribers.splice(idx, 1)
                }
            }),
        ))

    it("should deduplicate cascades and preserve FK order when chunked", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const category = new Category()
                category.name = "Chunked Category"

                const post = new Post()
                post.title = "Chunked Post"
                post.category = category

                // Stage child before parent, and stage cascaded parent explicitly
                uow.persist(post)
                uow.persist(category)

                await uow.flush({ chunk: 1 })

                expect(await dataSource.manager.count(Category)).to.equal(1)
                expect(await dataSource.manager.count(Post)).to.equal(1)

                // Now stage parent before child for removal with chunk: 1
                uow.remove(category)
                uow.remove(post)
                await uow.flush({ chunk: 1 })

                expect(await dataSource.manager.count(Post)).to.equal(0)
                expect(await dataSource.manager.count(Category)).to.equal(0)
            }),
        ))

    it("should support EntitySchema-backed plain objects with explicit target", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const uow = dataSource.createUnitOfWork()
                const note: PlainNote = { body: "Schema note" }

                uow.persist(PlainNoteSchema, note)
                await uow.flush()

                const saved = await dataSource.manager.findOneBy(
                    PlainNoteSchema,
                    { id: note.id },
                )
                expect(saved).to.not.be.null
                expect(saved!.body).to.equal("Schema note")

                uow.remove(PlainNoteSchema, saved!)
                await uow.flush()

                expect(
                    await dataSource.manager.count(PlainNoteSchema),
                ).to.equal(0)
            }),
        ))
})
