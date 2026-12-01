import "reflect-metadata"
import { expect } from "chai"
import { DataSource, EntitySchema } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Comment } from "./entity/Comment"
import { Post } from "./entity/Post"
import { TagSchema } from "./entity/Tag"

describe("columns > date value", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Comment, Post, TagSchema],
            enabledDrivers: [
                "better-sqlite3",
                "cockroachdb",
                "mariadb",
                "mssql",
                "mysql",
                "oracle",
                "postgres",
                "sap",
                "spanner",
                "sqljs",
            ],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should create the columns without a default or ON UPDATE clause", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                try {
                    for (const tableName of ["post", "tag"]) {
                        const table = await queryRunner.getTable(tableName)

                        for (const name of ["createdAt", "updatedAt"]) {
                            const column = table!.findColumnByName(name)!
                            expect(column.default).to.be.undefined
                            expect(column.onUpdate).to.be.undefined
                        }
                    }
                } finally {
                    await queryRunner.release()
                }
            }),
        ))

    it("should insert the generated values on save", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const post = await repository.save({ id: 1, title: "a" })

                expect(post.createdAt).to.be.a("string")
                expect(post.updatedAt).to.equal(post.createdAt)

                const loaded = await repository.findOneByOrFail({ id: 1 })
                expect(loaded.createdAt).to.equal(post.createdAt)
                expect(loaded.updatedAt).to.equal(post.updatedAt)
            }),
        ))

    it("should keep a value given for the column", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const createdAt = "2000-01-01T00:00:00.000Z"
                await repository.save({ id: 1, title: "a", createdAt })

                const loaded = await repository.findOneByOrFail({ id: 1 })
                expect(loaded.createdAt).to.equal(createdAt)
            }),
        ))

    it("should set a new update value on save, update and soft delete", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const post = await repository.save({ id: 1, title: "a" })
                const { createdAt } = post
                let { updatedAt } = post

                const expectUpdated = async () => {
                    const loaded = await repository.findOneOrFail({
                        where: { id: 1 },
                        withDeleted: true,
                    })
                    expect(loaded.createdAt).to.equal(createdAt)
                    expect(loaded.updatedAt > updatedAt).to.be.true
                    updatedAt = loaded.updatedAt
                }

                post.title = "b"
                await repository.save(post)
                await expectUpdated()

                await repository.update({ id: 1 }, { title: "c" })
                await expectUpdated()

                await repository.softDelete({ id: 1 })
                await expectUpdated()

                await repository.restore({ id: 1 })
                await expectUpdated()
            }),
        ))

    it("should set a new update value on upsert", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                if (!dataSource.driver.supportedUpsertTypes.length) return

                const repository = dataSource.getRepository(Post)
                const post = await repository.save({ id: 1, title: "a" })

                await repository.upsert({ id: 1, title: "b" }, ["id"])

                const loaded = await repository.findOneByOrFail({ id: 1 })
                expect(loaded.title).to.equal("b")
                expect(loaded.createdAt).to.equal(post.createdAt)
                expect(loaded.updatedAt > post.updatedAt).to.be.true
            }),
        ))

    it("should insert the generated values on upsert", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                if (!dataSource.driver.supportedUpsertTypes.length) return

                const repository = dataSource.getRepository(Post)
                await repository.upsert({ id: 1, title: "a" }, ["id"])

                const loaded = await repository.findOneByOrFail({ id: 1 })
                expect(loaded.createdAt).to.be.a("string")
                expect(loaded.updatedAt).to.be.a("string")
            }),
        ))

    it("should return the stored create value on a conflicting upsert", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                if (!dataSource.driver.supportedUpsertTypes.length) return

                const repository = dataSource.getRepository(Post)
                const post = await repository.save({ id: 1, title: "a" })

                const result = await repository.upsert({ id: 1, title: "b" }, [
                    "id",
                ])
                const { createdAt } = result.generatedMaps[0]

                if (createdAt !== undefined)
                    expect(createdAt).to.equal(post.createdAt)
            }),
        ))

    it("should apply the transformer once to the generated value", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Comment)
                const comment = await repository.save({ id: 1, text: "a" })

                const row = await dataSource
                    .createQueryBuilder()
                    .select("comment.createdAt", "value")
                    .from("comment", "comment")
                    .getRawOne()
                const stored = Object.values(row)[0] as string
                expect(stored.startsWith("t:")).to.be.true

                const loaded = await repository.findOneByOrFail({ id: 1 })
                expect(loaded.createdAt).to.equal(stored.slice(2))

                // drivers without RETURNING reload the row through the transformer and apply it again on save
                if (dataSource.driver.isReturningSqlSupported("insert"))
                    expect(comment.createdAt).to.equal(loaded.createdAt)
            }),
        ))

    it("should generate the values of an entity schema", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(TagSchema)
                const tag = await repository.save({ id: 1, name: "a" })
                expect(tag.createdAt).to.be.a("string")

                await repository.update({ id: 1 }, { name: "b" })

                const loaded = await repository.findOneByOrFail({ id: 1 })
                expect(loaded.createdAt).to.equal(tag.createdAt)
                expect(loaded.updatedAt > tag.updatedAt).to.be.true
            }),
        ))

    it("should bind the same values when the query is built again", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const query = dataSource
                    .createQueryBuilder()
                    .insert()
                    .into(Post)
                    .values({ id: 1, title: "a" })

                const [, logged] = query.getQueryAndParameters()
                const [, executed] = query.getQueryAndParameters()
                expect(executed).to.deep.equal(logged)
            }),
        ))

    it("should reject a value on a column that is not a create or update date", async () => {
        const dataSource = new DataSource({
            type: "sqljs",
            entities: [
                new EntitySchema<{ id: number; title: string }>({
                    name: "invalid",
                    columns: {
                        id: { type: Number, primary: true },
                        title: { type: String, value: () => "a" },
                    },
                }),
            ],
        })

        await expect(dataSource.initialize()).to.be.rejectedWith(
            'Column invalid.title defines "value"',
        )
    })
})
