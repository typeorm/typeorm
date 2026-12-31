import { expect } from "chai"
import "reflect-metadata"

import type { DataSource } from "../../../../src/data-source/DataSource"
import { DriverUtils } from "../../../../src/driver/DriverUtils"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Post } from "./entity/Post"

describe("cube-postgres", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
            enabledDrivers: ["postgres"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should create correct schema with Postgres' cube type", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                const schema = await queryRunner.getTable("post")
                await queryRunner.release()
                expect(schema).not.to.be.undefined
                const cubeColumn = schema!.columns.find(
                    (tableColumn) =>
                        tableColumn.name === "mainColor" &&
                        tableColumn.type === "cube" &&
                        !tableColumn.isArray,
                )
                expect(cubeColumn).to.not.be.undefined
                const cubeArrayColumn = schema!.columns.find(
                    (tableColumn) =>
                        tableColumn.name === "colors" &&
                        tableColumn.type === "cube" &&
                        tableColumn.isArray,
                )
                expect(cubeArrayColumn).to.not.be.undefined
            }),
        ))

    it("should persist cube correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const color = [255, 0, 0]
                const postRepo = dataSource.getRepository(Post)
                const post = new Post()
                post.mainColor = color
                const persistedPost = await postRepo.save(post)
                const foundPost = await postRepo.findOneByOrFail({
                    id: persistedPost.id,
                })
                expect(foundPost).to.exist
                expect(foundPost.mainColor).to.deep.equal(color)
            }),
        ))

    it("should update cube correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const color = [255, 0, 0]
                const color2 = [0, 255, 0]
                const postRepo = dataSource.getRepository(Post)
                const post = new Post()
                post.mainColor = color
                const persistedPost = await postRepo.save(post)

                await postRepo.update(
                    { id: persistedPost.id },
                    { mainColor: color2 },
                )

                const foundPost = await postRepo.findOneByOrFail({
                    id: persistedPost.id,
                })
                expect(foundPost).to.exist
                expect(foundPost.mainColor).to.deep.equal(color2)
            }),
        ))

    it("should re-save cube correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const color = [255, 0, 0]
                const color2 = [0, 255, 0]
                const postRepo = dataSource.getRepository(Post)
                const post = new Post()
                post.mainColor = color
                const persistedPost = await postRepo.save(post)

                persistedPost.mainColor = color2
                await postRepo.save(persistedPost)

                const foundPost = await postRepo.findOneByOrFail({
                    id: persistedPost.id,
                })
                expect(foundPost).to.exist
                expect(foundPost.mainColor).to.deep.equal(color2)
            }),
        ))

    it("should persist cube of arity 0 correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                // Get Postgres version because zero-length cubes are not legal
                // on all Postgres versions. Zero-length cubes are only tested
                // to be working on Postgres version >=10.6.
                if (
                    !DriverUtils.isReleaseVersionOrGreater(
                        dataSource.driver,
                        "10.6",
                    )
                ) {
                    return
                }

                const color: number[] = []
                const postRepo = dataSource.getRepository(Post)
                const post = new Post()
                post.mainColor = color
                const persistedPost = await postRepo.save(post)
                const foundPost = await postRepo.findOneByOrFail({
                    id: persistedPost.id,
                })
                expect(foundPost).to.exist
                expect(foundPost.mainColor).to.deep.equal(color)
            }),
        ))

    it("should be able to order cube by euclidean distance", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const color1 = [255, 0, 0]
                const color2 = [255, 255, 0]
                const color3 = [255, 255, 255]

                const post1 = new Post()
                post1.mainColor = color1
                const post2 = new Post()
                post2.mainColor = color2
                const post3 = new Post()
                post3.mainColor = color3
                await dataSource.manager.save([post1, post2, post3])

                const posts = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .orderBy("\"mainColor\" <-> '(0, 255, 0)'", "DESC")
                    .getMany()

                const postIds = posts.map((post) => post.id)
                expect(postIds).to.deep.equal([post1.id, post3.id, post2.id])
            }),
        ))

    it("should persist cube array correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const colors = [
                    [255, 0, 0],
                    [255, 255, 0],
                ]
                const postRepo = dataSource.getRepository(Post)
                const post = new Post()
                post.colors = colors
                const persistedPost = await postRepo.save(post)
                const foundPost = await postRepo.findOneByOrFail({
                    id: persistedPost.id,
                })
                expect(foundPost).to.exist
                expect(foundPost.colors).to.deep.equal(colors)
            }),
        ))

    it("should persist cube array with any number of coordinates and any values correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const cubes = [
                    [1, -2],
                    [3, 4],
                    [-5],
                    [6],
                    [1e-7, 1e30],
                    [0.5, -0.25, 0],
                ]
                const postRepo = dataSource.getRepository(Post)
                const post = new Post()
                post.colors = cubes
                const persistedPost = await postRepo.save(post)
                const foundPost = await postRepo.findOneByOrFail({
                    id: persistedPost.id,
                })
                expect(foundPost.colors).to.deep.equal(cubes)
            }),
        ))

    it("should persist cube array with cubes of arity 0 correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const cubes = [[], [1, 2], []]
                const postRepo = dataSource.getRepository(Post)
                const post = new Post()
                post.colors = cubes
                const persistedPost = await postRepo.save(post)
                const foundPost = await postRepo.findOneByOrFail({
                    id: persistedPost.id,
                })
                expect(foundPost.colors).to.deep.equal(cubes)
            }),
        ))

    it("should keep both corners of a cube when loading and re-saving", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepo = dataSource.getRepository(Post)
                const { id } = await postRepo.save(new Post())
                await dataSource.query(
                    `UPDATE "post" SET "mainColor" = '(1,2),(3,4)', "colors" = '{"(1,2),(3,4)","(5),(6)","(7,8)"}' WHERE "id" = $1`,
                    [id],
                )

                const post = await postRepo.findOneByOrFail({ id })
                expect(post.mainColor).to.deep.equal([
                    [1, 2],
                    [3, 4],
                ])
                expect(post.colors).to.deep.equal([
                    [
                        [1, 2],
                        [3, 4],
                    ],
                    [[5], [6]],
                    [7, 8],
                ])

                post.colors.push([9])
                await postRepo.save(post)

                const [raw] = await dataSource.query(
                    `SELECT "mainColor"::text AS "mainColor", "colors"::text AS "colors" FROM "post" WHERE "id" = $1`,
                    [id],
                )
                expect(raw).to.deep.equal({
                    mainColor: "(1, 2),(3, 4)",
                    colors: '{"(1, 2),(3, 4)","(5),(6)","(7, 8)",(9)}',
                })
            }),
        ))

    it("should re-save cube array with NULL elements", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepo = dataSource.getRepository(Post)
                const { id } = await postRepo.save({ colors: [[1, 2], null] })

                const post = await postRepo.findOneByOrFail({ id })
                expect(post.colors).to.deep.equal([[1, 2], undefined])

                post.colors.push([3, 4])
                await postRepo.save(post)

                const foundPost = await postRepo.findOneByOrFail({ id })
                expect(foundPost.colors).to.deep.equal([
                    [1, 2],
                    undefined,
                    [3, 4],
                ])
            }),
        ))

    it("should not update unchanged cubes", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepo = dataSource.getRepository(Post)
                const { id } = await postRepo.save({
                    mainColor: [
                        [1, 2],
                        [3, 4],
                    ],
                    colors: [[1, 2], null],
                })
                // xmin changes every time the row is updated
                const getRowVersion = async () => {
                    const [row] = await dataSource.query(
                        `SELECT "xmin"::text AS "xmin" FROM "post" WHERE "id" = $1`,
                        [id],
                    )
                    return row.xmin
                }
                const rowVersion = await getRowVersion()

                const post = await postRepo.findOneByOrFail({ id })
                await postRepo.save(post)
                expect(await getRowVersion()).to.equal(rowVersion)

                post.mainColor = [
                    [1, 2],
                    [3, 5],
                ]
                await postRepo.save(post)
                expect(await getRowVersion()).to.not.equal(rowVersion)
            }),
        ))
})
