import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Post } from "./entity/Post"

describe("persistence > multiple entities", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Post],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const createPosts = (title: string) =>
        Array.from({ length: 20 }, (_, index) => ({ id: index + 1, title }))

    it("should update all entities", () =>
        Promise.all(
            dataSources.map(async ({ manager }) => {
                await manager.save(Post, createPosts("Hello"))

                await manager.save(Post, createPosts("Changed"))

                expect(
                    await manager.countBy(Post, { title: "Changed" }),
                ).to.equal(20)
            }),
        ))

    it("should soft-remove and recover all entities", () =>
        Promise.all(
            dataSources.map(async ({ manager }) => {
                await manager.save(Post, createPosts("Hello"))

                await manager.softRemove(await manager.find(Post))
                expect(await manager.count(Post)).to.equal(0)

                await manager.recover(
                    await manager.find(Post, { withDeleted: true }),
                )
                expect(await manager.count(Post)).to.equal(20)
            }),
        ))
})
