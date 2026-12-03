import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../utils/test-utils"
import { Post } from "./entity/Post"
import { PostSubscriber } from "./subscriber/PostSubscriber"

describe("github issues > #12005 Repository.save() with plain objects runs entity listeners and gives subscribers entity instances", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Post],
            subscribers: [PostSubscriber],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(async () => {
        PostSubscriber.receivedInstances.clear()
        await reloadTestingDatabases(dataSources)
    })
    after(() => closeTestingConnections(dataSources))

    it("runs @BeforeInsert for a plain object and keeps the given object's identity", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const post = { title: "Hello World" }

                const saved = await repository.save(post)

                expect(saved).to.equal(post)
                expect(saved.id).to.be.a("number")
                expect((saved as Post).slug).to.equal("hello-world")
                const loaded = await repository.findOneByOrFail({
                    id: saved.id,
                })
                expect(loaded.slug).to.equal("hello-world")
                expect(
                    PostSubscriber.receivedInstances.get(dataSource),
                ).to.deep.equal([true])
            }),
        ))

    it("runs @BeforeInsert for a parsed JSON body with a __proto__ key", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const post = JSON.parse(
                    '{"title": "Hello World", "__proto__": {}}',
                ) as Partial<Post>

                const saved = await repository.save(post)

                const loaded = await repository.findOneByOrFail({
                    id: saved.id,
                })
                expect(loaded.slug).to.equal("hello-world")
            }),
        ))

    it("handles arrays mixing plain objects and instances", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const instance = repository.create({ title: "First Post" })
                const plain = { title: "Second Post" }

                const saved = await repository.save([instance, plain])

                expect(saved[0]).to.equal(instance)
                expect(saved[1]).to.equal(plain)
                expect(saved.map((post) => (post as Post).slug)).to.deep.equal([
                    "first-post",
                    "second-post",
                ])
                expect(
                    PostSubscriber.receivedInstances.get(dataSource),
                ).to.deep.equal([true, true])
            }),
        ))
})
