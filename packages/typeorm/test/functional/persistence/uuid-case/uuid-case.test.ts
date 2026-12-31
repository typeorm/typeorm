import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Author } from "./entity/Author"
import { Category } from "./entity/Category"
import { Comment } from "./entity/Comment"
import { Post } from "./entity/Post"
import { Translation } from "./entity/Translation"

const lowercaseId = "58b1b016-54ed-477d-95e0-61a0f3fb3a61"
const uppercaseId = lowercaseId.toUpperCase()

// GitHub issue #10439
describe("persistence > uuid case", () => {
    describe("databases with a uuid type", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                entities: [Author, Category, Comment, Post, Translation],
                enabledDrivers: ["cockroachdb", "mariadb", "mssql", "postgres"],
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        // databases return either lowercase or uppercase ids, so both are tested
        for (const id of [lowercaseId, uppercaseId]) {
            const description = id === lowercaseId ? "lowercase" : "uppercase"

            it(`should update an existing entity with a ${description} id`, () =>
                Promise.all(
                    dataSources.map(async ({ manager }) => {
                        await manager.insert(Post, { id, title: "Hello" })

                        await manager.save(Post, { id, title: "Changed" })

                        const posts = await manager.find(Post)
                        expect(posts).to.have.length(1)
                        expect(posts[0].title).to.equal("Changed")
                        expect(posts[0].version).to.equal(2)
                    }),
                ))

            it(`should update an existing entity with a ${description} id in a composite key`, () =>
                Promise.all(
                    dataSources.map(async ({ manager }) => {
                        await manager.insert(Translation, [
                            { postId: id, language: "en", title: "Hello" },
                            { postId: id, language: "de", title: "Hallo" },
                        ])

                        await manager.save(Translation, {
                            postId: id,
                            language: "de",
                            title: "Servus",
                        })

                        const translations = await manager.find(Translation, {
                            order: { language: "ASC" },
                        })
                        expect(
                            translations.map(({ title }) => title),
                        ).to.deep.equal(["Servus", "Hello"])
                    }),
                ))

            it(`should not change relations with ${description} ids`, () =>
                Promise.all(
                    dataSources.map(async ({ manager }) => {
                        await manager.insert(Author, { id })
                        await manager.insert(Category, { id })
                        const createPost = () => ({
                            id,
                            title: "Hello",
                            author: { id },
                            categories: [{ id }],
                            comments: [{ id, text: "First" }],
                        })
                        await manager.save(Post, createPost())

                        await manager.save(Post, createPost())

                        const post = await manager.findOneOrFail(Post, {
                            where: { id },
                            relations: {
                                author: true,
                                categories: true,
                                comments: true,
                            },
                        })
                        expect(post.version).to.equal(1)
                        expect(post.author.id.toLowerCase()).to.equal(
                            lowercaseId,
                        )
                        expect(post.categories).to.have.length(1)
                        expect(post.comments).to.have.length(1)
                        expect(post.comments[0].text).to.equal("First")
                    }),
                ))
        }
    })

    describe("databases without a uuid type", () => {
        let dataSources: DataSource[]
        before(async () => {
            dataSources = await createTestingConnections({
                entities: [Category],
                enabledDrivers: ["better-sqlite3", "oracle", "sqljs"],
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        it("should still distinguish ids by their case", () =>
            Promise.all(
                dataSources.map(async ({ manager }) => {
                    await manager.save(Category, { id: lowercaseId })
                    await manager.save(Category, { id: uppercaseId })

                    expect(await manager.count(Category)).to.equal(2)
                }),
            ))
    })
})
