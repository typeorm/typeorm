import "reflect-metadata"
import {
    createTestingConnections as createTestingDatasources,
    closeTestingConnections,
    reloadTestingDatabases,
} from "../../utils/test-utils"
import type { DataSource } from "../../../src/data-source/DataSource"
import { expect } from "chai"
import { EntitySchema, MoreThan } from "../../../src"

const Post = new EntitySchema<any>({
    name: "post",
    columns: {
        id: { type: Number, primary: true, generated: true },
        title: { type: String },
    },
    relations: {
        tags: {
            type: "many-to-many",
            target: "tag",
            joinTable: { name: "post_tags_tag" },
            inverseSide: "posts",
        },
    },
})

const Tag = new EntitySchema<any>({
    name: "tag",
    columns: {
        id: { type: Number, primary: true, generated: true },
        value: { type: Number },
    },
    relations: {
        // The owning side (Post.tags) declares the join table; declaring it on
        // both sides overwrites the junction metadata and reverses its columns.
        posts: {
            type: "many-to-many",
            target: "post",
            inverseSide: "posts",
        },
    },
})

describe("github issues > #13217 relation count condition in a where array is ANDed with the whole query", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingDatasources({
            entities: [Post, Tag],
            enabledDrivers: ["better-sqlite3"],
            schemaCreate: true,
            dropSchema: true,
        })
    })

    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("ORs the relation count with the other where items", async () => {
        await Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepo = dataSource.getRepository(Post)
                const tagRepo = dataSource.getRepository(Tag)

                const post1 = await postRepo.save({ title: "Post #3" })
                const post2 = await postRepo.save({ title: "Post #4" })
                await tagRepo.save({ value: 1 })
                const tag2 = await tagRepo.save({ value: 2 })
                await tagRepo.save({ value: 3 })
                await dataSource
                    .createQueryBuilder()
                    .relation(Post, "tags")
                    .of(post2)
                    .add(tag2.id)

                // Post #3 has no tags; Post #4 has one. A count > 1 matches
                // neither, but the OR with the title item must return Post #3.
                const found = await postRepo.find({
                    where: [{ title: "Post #3" }, { tags: MoreThan(1) }],
                })

                expect(found.map((p) => p.title)).to.eql(["Post #3"])
                void post1
            }),
        )
    })
})
