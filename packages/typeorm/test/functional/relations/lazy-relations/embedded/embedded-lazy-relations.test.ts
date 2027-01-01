import "reflect-metadata"
import { expect } from "chai"
import sinon from "sinon"
import type { DataSource } from "../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { Author } from "./entity/Author"
import { Editorial } from "./entity/Editorial"
import { NestedPost } from "./entity/NestedPost"
import { Post } from "./entity/Post"
import { Profile } from "./entity/Profile"

describe("relations > lazy relations > embedded", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Post, Profile, NestedPost],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    afterEach(() => sinon.restore())
    after(() => closeTestingConnections(dataSources))

    it("should persist a promise assigned to an embedded lazy relation", async () => {
        for (const dataSource of dataSources) {
            const profile = await dataSource.manager.save(Profile, {
                about: "John Doe profile",
            })
            const post = new Post()
            post.title = "Post with embedded author"
            post.author = new Author()
            post.author.name = "John Doe"
            post.author.profile = Promise.resolve(profile)

            await dataSource.manager.save(post)

            const loaded = await dataSource.manager.findOneByOrFail(Post, {
                id: post.id,
            })
            expect(await loaded.author.profile).to.deep.equal(profile)
        }
    })

    it("should lazy load an embedded relation using the owning entity's id", async () => {
        for (const dataSource of dataSources) {
            const profile = await dataSource.manager.save(Profile, {
                about: "John Doe profile",
            })
            const post = await dataSource.manager.save(Post, {
                title: "Post with embedded author",
                author: { name: "John Doe" },
            })
            // Seed the FK directly so this test isolates loading from assignment.
            const relation = dataSource
                .getMetadata(Post)
                .findRelationWithPropertyPath("author.profile")!
            await dataSource
                .createQueryBuilder()
                .update(Post)
                .set({
                    author: {
                        [relation.joinColumns[0].propertyName]: profile.id,
                    },
                })
                .where("id = :id", { id: post.id })
                .execute()

            const loaded = await dataSource.manager.findOneByOrFail(Post, {
                id: post.id,
            })
            const load = sinon.spy(dataSource.relationLoader, "load")
            const first = loaded.author.profile
            const second = loaded.author.profile

            expect(await first).to.deep.equal(profile)
            expect(await second).to.deep.equal(profile)
            expect(await loaded.author.profile).to.deep.equal(profile)
            expect(load.calledOnce).to.be.true
        }
    })

    it("should read a missing embedded relation without throwing", () => {
        for (const dataSource of dataSources) {
            const relation = dataSource
                .getMetadata(Post)
                .findRelationWithPropertyPath("author.profile")!
            expect(relation.getEntityValue(new Post())).to.be.undefined
            expect(relation.getEntityValue({ author: null })).to.be.undefined
        }
    })

    it("should cache a missing embedded relation", async () => {
        for (const dataSource of dataSources) {
            const post = await dataSource.manager.save(Post, {
                title: "Post without a profile",
                author: { name: "John Doe" },
            })
            const loaded = await dataSource.manager.findOneByOrFail(Post, {
                id: post.id,
            })
            const load = sinon.spy(dataSource.relationLoader, "load")

            expect(await loaded.author.profile).to.be.null
            expect(await loaded.author.profile).to.be.null
            expect(load.calledOnce).to.be.true
        }
    })

    it("should bind nested embedded relations to each owning entity", async () => {
        for (const dataSource of dataSources) {
            const profiles = await dataSource.manager.save(Profile, [
                { about: "First profile" },
                { about: "Second profile" },
            ])
            const posts: NestedPost[] = []
            for (const profile of profiles) {
                const post = new NestedPost()
                post.editorial = new Editorial()
                post.editorial.author = new Author()
                post.editorial.author.name = profile.about
                post.editorial.author.profile = Promise.resolve(profile)
                posts.push(await dataSource.manager.save(post))
            }

            for (const [index, post] of posts.entries()) {
                const loaded = await dataSource.manager.findOneByOrFail(
                    NestedPost,
                    { id: post.id },
                )
                expect(await loaded.editorial.author.profile).to.deep.equal(
                    profiles[index],
                )
                expect(loaded).not.to.have.property("profile")
            }
        }
    })

    it("should copy an embedded loaded relation without starting another load", async () => {
        for (const dataSource of dataSources) {
            const profile = await dataSource.manager.save(Profile, {
                about: "John Doe profile",
            })
            const post = dataSource.manager.create(Post, {
                title: "Post with embedded author",
                author: { name: "John Doe" },
            })
            post.author.profile = Promise.resolve(profile)
            await dataSource.manager.save(post)

            const loaded = await dataSource.manager.findOneOrFail(Post, {
                where: { id: post.id },
                relations: { author: { profile: true } },
            })
            const load = sinon.spy(dataSource.relationLoader, "load")
            const copy = dataSource.manager.create(Post, loaded)

            expect(await copy.author.profile).to.deep.equal(profile)
            expect(load.called).to.be.false
        }
    })
})
