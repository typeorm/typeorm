import "../../../utils/test-setup"
import { expect } from "chai"
import { Album } from "./entity/Album"
import { Category } from "./entity/Category"
import {
    Column,
    DataSource,
    Entity,
    PrimaryGeneratedColumn,
    ViewColumn,
    ViewEntity,
    VirtualColumn,
} from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Photo } from "./entity/Photo"
import { PhotoAlbumCategory } from "./entity/PhotoAlbumCategory"
import { Post } from "./entity/Post"
import { PostCategory } from "./entity/PostCategory"
import { PhotoAlbum } from "./entity/PhotoAlbum"

describe("view entity > general", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            disabledDrivers: ["spanner"],
            entities: [__dirname + "/entity/*{.js,.ts}"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should create entity view from query builder definition", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()

                const postCategory = await queryRunner.getView("post_category")
                const photoAlbumCategory = await queryRunner.getView(
                    "photo_album_category",
                )

                expect(postCategory).to.be.exist
                expect(photoAlbumCategory).to.be.exist

                await queryRunner.release()
            }),
        ))

    it("should correctly return data from View", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const category1 = new Category()
                category1.name = "Cars"
                await dataSource.manager.save(category1)

                const category2 = new Category()
                category2.name = "Airplanes"
                await dataSource.manager.save(category2)

                const post1 = new Post()
                post1.name = "About BMW"
                post1.categoryId = category1.id
                await dataSource.manager.save(post1)

                const post2 = new Post()
                post2.name = "About Boeing"
                post2.categoryId = category2.id
                await dataSource.manager.save(post2)

                const album1 = new Album()
                album1.name = "BMW photos"
                album1.categoryId = category1.id
                await dataSource.manager.save(album1)

                const album2 = new Album()
                album2.name = "Boeing photos"
                album2.categoryId = category2.id
                await dataSource.manager.save(album2)

                const photo1 = new Photo()
                photo1.name = "BMW E39"
                photo1.albumId = album1.id
                await dataSource.manager.save(photo1)

                const photo2 = new Photo()
                photo2.name = "BMW E60"
                photo2.albumId = album1.id
                await dataSource.manager.save(photo2)

                const photo3 = new Photo()
                photo3.name = "Boeing 737"
                photo3.albumId = album2.id
                await dataSource.manager.save(photo3)

                const postCategories =
                    await dataSource.manager.find(PostCategory)
                postCategories.length.should.be.equal(2)

                const postId1 =
                    dataSource.driver.options.type === "cockroachdb" ? "1" : 1
                postCategories[0].id.should.be.equal(postId1)
                postCategories[0].name.should.be.equal("About BMW")
                postCategories[0].categoryName.should.be.equal("Cars")

                const postId2 =
                    dataSource.driver.options.type === "cockroachdb" ? "2" : 2
                postCategories[1].id.should.be.equal(postId2)
                postCategories[1].name.should.be.equal("About Boeing")
                postCategories[1].categoryName.should.be.equal("Airplanes")

                const photoAlbumCategories =
                    await dataSource.manager.find(PhotoAlbumCategory)
                photoAlbumCategories.length.should.be.equal(2)

                const photoId1 =
                    dataSource.driver.options.type === "cockroachdb" ? "1" : 1
                photoAlbumCategories[0].id.should.be.equal(photoId1)
                photoAlbumCategories[0].name.should.be.equal("BMW E39")
                photoAlbumCategories[0].albumName.should.be.equal("BMW photos")
                photoAlbumCategories[0].categoryName.should.be.equal("Cars")

                const photoId2 =
                    dataSource.driver.options.type === "cockroachdb" ? "2" : 2
                photoAlbumCategories[1].id.should.be.equal(photoId2)
                photoAlbumCategories[1].name.should.be.equal("BMW E60")
                photoAlbumCategories[1].albumName.should.be.equal("BMW photos")
                photoAlbumCategories[1].categoryName.should.be.equal("Cars")

                const albumId =
                    dataSource.driver.options.type === "cockroachdb" ? "1" : 1
                const photoAlbumCategory =
                    await dataSource.manager.findOneByOrFail(
                        PhotoAlbumCategory,
                        { id: 1 },
                    )
                photoAlbumCategory.id.should.be.equal(photoId1)
                photoAlbumCategory.name.should.be.equal("BMW E39")
                photoAlbumCategory.albumName.should.be.equal("BMW photos")
                photoAlbumCategory.categoryName.should.be.equal("Cars")
                photoAlbumCategory.photoAlbumId.should.be.equal(albumId)

                const photoAlbums = await dataSource.manager.find(PhotoAlbum)
                const photoId3 =
                    dataSource.driver.options.type === "cockroachdb" ? "3" : 3
                photoAlbums[0].id.should.be.equal(photoId3)
                photoAlbums[0].name.should.be.equal("boeing737")
                photoAlbums[0].albumName.should.be.equal("BOEING PHOTOS")
            }),
        ))

    it("should paginate joined queries on view entities without primary columns", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const category1 = new Category()
                category1.name = "Cars"
                await dataSource.manager.save(category1)

                const category2 = new Category()
                category2.name = "Airplanes"
                await dataSource.manager.save(category2)

                const post1 = new Post()
                post1.name = "About BMW"
                post1.categoryId = category1.id
                await dataSource.manager.save(post1)

                const post2 = new Post()
                post2.name = "About Boeing"
                post2.categoryId = category2.id
                await dataSource.manager.save(post2)

                const [items, count] = await dataSource
                    .createQueryBuilder(PostCategory, "pc")
                    .leftJoin(Category, "cat", "cat.name = pc.categoryName")
                    .orderBy("pc.id", "ASC")
                    .take(1)
                    .getManyAndCount()

                expect(count).to.equal(2)
                expect(items).to.have.length(1)
                expect(items[0].name).to.equal("About BMW")

                const secondPage = await dataSource
                    .createQueryBuilder(PostCategory, "pc")
                    .leftJoin(Category, "cat", "cat.name = pc.categoryName")
                    .orderBy("pc.id", "ASC")
                    .skip(1)
                    .take(1)
                    .getMany()

                expect(secondPage).to.have.length(1)
                expect(secondPage[0].name).to.equal("About Boeing")
            }),
        ))

    it("should paginate partially selected joined queries on view entities without leaking unrequested columns", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const category1 = new Category()
                category1.name = "Cars"
                await dataSource.manager.save(category1)

                const category2 = new Category()
                category2.name = "Airplanes"
                await dataSource.manager.save(category2)

                const post1 = new Post()
                post1.name = "About BMW"
                post1.categoryId = category1.id
                await dataSource.manager.save(post1)

                const post2 = new Post()
                post2.name = "About Boeing"
                post2.categoryId = category2.id
                await dataSource.manager.save(post2)

                const [items, count] = await dataSource
                    .createQueryBuilder(PostCategory, "pc")
                    .select("pc.name")
                    .leftJoin(Category, "cat", "cat.name = pc.categoryName")
                    .orderBy("pc.id", "ASC")
                    .skip(1)
                    .take(1)
                    .getManyAndCount()

                expect(count).to.equal(2)
                expect(items).to.have.length(1)
                expect(items[0].name).to.equal("About Boeing")
                expect(items[0].id).to.be.undefined
                expect(items[0].categoryName).to.be.undefined
            }),
        ))
})

describe("view entity > joined pagination edge cases", () => {
    @Entity("edge_category")
    class EdgeCategory {
        @PrimaryGeneratedColumn()
        id: number

        @Column()
        name: string
    }

    @Entity("edge_post")
    class EdgePost {
        @PrimaryGeneratedColumn()
        id: number

        @Column()
        name: string

        @Column({ type: "int", nullable: true })
        categoryId: number | null
    }

    @ViewEntity({
        name: "edge_post_view",
        expression: (connection: DataSource) =>
            connection
                .createQueryBuilder()
                .select("post.id", "id")
                .addSelect("post.name", "name")
                .addSelect("post.name", "secret")
                .addSelect("category.name", "categoryName")
                .from(EdgePost, "post")
                .leftJoin(
                    EdgeCategory,
                    "category",
                    "category.id = post.categoryId",
                ),
    })
    class EdgePostView {
        @ViewColumn()
        id: number

        @ViewColumn()
        name: string

        @Column({ select: false })
        secret: string

        @ViewColumn()
        categoryName: string | null

        @VirtualColumn({
            type: "varchar",
            query: (alias) => `UPPER(${alias}.name)`,
        })
        upperName: string
    }

    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            disabledDrivers: ["spanner"],
            entities: [EdgeCategory, EdgePost, EdgePostView],
        })

        for (const dataSource of dataSources) {
            const upperNameMetadata = dataSource
                .getMetadata(EdgePostView)
                .columns.find((col) => col.propertyName === "upperName")!
            upperNameMetadata.query = (alias) =>
                `UPPER(${alias}.${dataSource.driver.escape("name")})`
        }
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should count and paginate view rows with null left-join columns and virtual columns", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const category = new EdgeCategory()
                category.name = "Cars"
                await dataSource.manager.save(category)

                const matchedPost = new EdgePost()
                matchedPost.name = "About BMW"
                matchedPost.categoryId = category.id
                await dataSource.manager.save(matchedPost)

                const unmatchedPost = new EdgePost()
                unmatchedPost.name = "Uncategorized"
                unmatchedPost.categoryId = null
                await dataSource.manager.save(unmatchedPost)

                const [firstPage, count] = await dataSource
                    .createQueryBuilder(EdgePostView, "v")
                    .leftJoin(EdgeCategory, "cat", "cat.name = v.categoryName")
                    .orderBy("v.id", "ASC")
                    .take(1)
                    .getManyAndCount()

                expect(count).to.equal(2)
                expect(firstPage).to.have.length(1)
                expect(firstPage[0].name).to.equal("About BMW")
                expect(firstPage[0].upperName).to.equal("ABOUT BMW")

                const secondPage = await dataSource
                    .createQueryBuilder(EdgePostView, "v")
                    .leftJoin(EdgeCategory, "cat", "cat.name = v.categoryName")
                    .orderBy("v.id", "ASC")
                    .skip(1)
                    .take(1)
                    .getMany()

                expect(secondPage).to.have.length(1)
                expect(secondPage[0].name).to.equal("Uncategorized")
                expect(secondPage[0].categoryName).to.be.null
                expect(secondPage[0].upperName).to.equal("UNCATEGORIZED")
            }),
        ))

    it("should exclude non-comparable postgres json columns from distinct key selection", async () => {
        @ViewEntity({
            name: "pg_json_view",
            expression: "SELECT 1 AS id, '{}'::json AS payload",
        })
        class PgJsonView {
            @ViewColumn()
            id: number

            @Column({ type: "json" })
            payload: Record<string, unknown>
        }

        const pgDataSource = new DataSource({
            type: "postgres",
            entities: [PgJsonView],
        })
        await (
            pgDataSource as unknown as { buildMetadatas(): Promise<void> }
        ).buildMetadatas()

        const qb = pgDataSource
            .createQueryBuilder(PgJsonView, "v")
            .leftJoin("other", "o", "1 = 1")
            .take(1)
        const metadata = pgDataSource.getMetadata(PgJsonView)
        const keyColumns = (
            qb as unknown as {
                getDistinctKeyColumns(m: typeof metadata): {
                    databaseName: string
                }[]
            }
        ).getDistinctKeyColumns(metadata)
        const countExpr = (
            qb as unknown as { computeCountExpression(): string }
        ).computeCountExpression()

        expect(keyColumns.map((col) => col.databaseName)).to.deep.equal(["id"])
        expect(countExpr).to.not.include("payload")
    })

    it("should not expose select: false columns on view entities in unpaginated or paginated queries", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const category = new EdgeCategory()
                category.name = "Cars"
                await dataSource.manager.save(category)

                const post = new EdgePost()
                post.name = "About BMW"
                post.categoryId = category.id
                await dataSource.manager.save(post)

                const { entities, raw } = await dataSource
                    .createQueryBuilder(EdgePostView, "v")
                    .getRawAndEntities()

                expect(entities).to.have.length(1)
                expect(entities[0].secret).to.be.undefined
                expect(raw[0]).to.not.have.property("v_secret")

                const paginated = await dataSource
                    .createQueryBuilder(EdgePostView, "v")
                    .leftJoin(EdgeCategory, "cat", "cat.name = v.categoryName")
                    .orderBy("v.id", "ASC")
                    .take(1)
                    .getRawAndEntities()

                expect(paginated.entities).to.have.length(1)
                expect(paginated.entities[0].secret).to.be.undefined
                expect(paginated.raw[0]).to.not.have.property("v_secret")
            }),
        ))

    it("should preserve caller projection in grouped unpaginated view queries", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const category = new EdgeCategory()
                category.name = "Cars"
                await dataSource.manager.save(category)

                const post1 = new EdgePost()
                post1.name = "About BMW"
                post1.categoryId = category.id
                await dataSource.manager.save(post1)

                const post2 = new EdgePost()
                post2.name = "About Audi"
                post2.categoryId = category.id
                await dataSource.manager.save(post2)

                const { raw } = await dataSource
                    .createQueryBuilder(EdgePostView, "v")
                    .select("v.categoryName", "categoryName")
                    .addSelect("COUNT(*)", "postCount")
                    .groupBy("v.categoryName")
                    .getRawAndEntities()

                expect(raw).to.have.length(1)
                expect(Number(raw[0].postCount)).to.equal(2)
            }),
        ))

    it("should exclude non-comparable oracle lob columns from distinct key selection", async () => {
        @ViewEntity({
            name: "oracle_clob_view",
            expression: "SELECT 1 AS id, TO_CLOB('body') AS body FROM DUAL",
        })
        class OracleClobView {
            @ViewColumn()
            id: number

            @Column({ type: "clob" })
            body: string
        }

        const oracleDataSource = new DataSource({
            type: "oracle",
            entities: [OracleClobView],
        })
        await (
            oracleDataSource as unknown as { buildMetadatas(): Promise<void> }
        ).buildMetadatas()

        const qb = oracleDataSource
            .createQueryBuilder(OracleClobView, "v")
            .leftJoin("other", "o", "1 = 1")
            .take(1)
        const metadata = oracleDataSource.getMetadata(OracleClobView)
        const keyColumns = (
            qb as unknown as {
                getDistinctKeyColumns(m: typeof metadata): {
                    databaseName: string
                }[]
            }
        ).getDistinctKeyColumns(metadata)
        const countExpr = (
            qb as unknown as { computeCountExpression(): string }
        ).computeCountExpression()

        expect(keyColumns.map((col) => col.databaseName)).to.deep.equal(["id"])
        expect(countExpr).to.not.include("body")
    })

    it("should paginate joined view queries grouped by all key columns or by a coarser group", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const cars = new EdgeCategory()
                cars.name = "Cars"
                await dataSource.manager.save(cars)

                const planes = new EdgeCategory()
                planes.name = "Airplanes"
                await dataSource.manager.save(planes)

                const post1 = new EdgePost()
                post1.name = "About BMW"
                post1.categoryId = cars.id
                await dataSource.manager.save(post1)

                const post2 = new EdgePost()
                post2.name = "About Audi"
                post2.categoryId = cars.id
                await dataSource.manager.save(post2)

                const post3 = new EdgePost()
                post3.name = "About Boeing"
                post3.categoryId = planes.id
                await dataSource.manager.save(post3)

                const fullKeyGrouped = await dataSource
                    .createQueryBuilder(EdgePostView, "v")
                    .select("v.name")
                    .leftJoin(EdgeCategory, "cat", "cat.name = v.categoryName")
                    .groupBy("v.id")
                    .addGroupBy("v.name")
                    .addGroupBy("v.categoryName")
                    .orderBy("v.id", "ASC")
                    .skip(1)
                    .take(1)
                    .getMany()

                expect(fullKeyGrouped).to.have.length(1)
                expect(fullKeyGrouped[0].name).to.equal("About Audi")
                expect(fullKeyGrouped[0].id).to.be.undefined
                expect(fullKeyGrouped[0].categoryName).to.be.undefined

                const coarseGrouped = await dataSource
                    .createQueryBuilder(EdgePostView, "v")
                    .select("v.categoryName", "categoryName")
                    .addSelect("COUNT(*)", "postCount")
                    .leftJoin(EdgeCategory, "cat", "cat.name = v.categoryName")
                    .groupBy("v.categoryName")
                    .orderBy("v.categoryName", "ASC")
                    .skip(1)
                    .take(1)
                    .getRawAndEntities()

                expect(coarseGrouped.raw).to.have.length(1)
                expect(coarseGrouped.raw[0].categoryName).to.equal("Cars")
                expect(Number(coarseGrouped.raw[0].postCount)).to.equal(2)
            }),
        ))

    it("should count distinct joined view tuples without delimiter collisions", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const category = new EdgeCategory()
                category.name = "Cars"
                await dataSource.manager.save(category)

                const post1 = new EdgePost()
                post1.name = "a|;|1:b"
                post1.categoryId = category.id
                await dataSource.manager.save(post1)

                const post2 = new EdgePost()
                post2.name = "a"
                post2.categoryId = category.id
                await dataSource.manager.save(post2)

                const count = await dataSource
                    .createQueryBuilder(EdgePostView, "v")
                    .leftJoin(EdgeCategory, "cat", "cat.name = v.categoryName")
                    .getCount()

                expect(count).to.equal(2)
            }),
        ))

    it("should preserve field boundaries for colliding view tuples across separate columns", async () => {
        @Entity("tuple_source")
        class TupleSource {
            @PrimaryGeneratedColumn()
            id: number

            @Column()
            colA: string

            @Column()
            colB: string
        }

        @ViewEntity({
            name: "tuple_view",
            expression: (connection: DataSource) =>
                connection
                    .createQueryBuilder()
                    .select("t.colA", "colA")
                    .addSelect("t.colB", "colB")
                    .from(TupleSource, "t"),
        })
        class TupleView {
            @ViewColumn()
            colA: string

            @ViewColumn()
            colB: string
        }

        const localDataSources = await createTestingConnections({
            disabledDrivers: ["spanner"],
            entities: [TupleSource, TupleView],
        })
        try {
            await reloadTestingDatabases(localDataSources)
            await Promise.all(
                localDataSources.map(async (dataSource) => {
                    await dataSource.manager.save(TupleSource, [
                        { colA: "a|;|1:b", colB: "c" },
                        { colA: "a", colB: "b|;|1:c" },
                    ])

                    const [items, total] = await dataSource
                        .createQueryBuilder(TupleView, "v")
                        .leftJoin(TupleSource, "s", "1 = 1")
                        .orderBy("v.colA", "ASC")
                        .take(1)
                        .getManyAndCount()

                    expect(total).to.equal(2)
                    expect(items).to.have.length(1)
                }),
            )
        } finally {
            await closeTestingConnections(localDataSources)
        }
    })

    it("should preserve datetime precision and escape delimiters in mssql fallback count expressions", async () => {
        @ViewEntity({
            name: "mssql_dt_view",
            expression:
                "SELECT CAST('2026-01-01T00:00:15.123' AS datetime) AS createdAt, 'a|b' AS label",
        })
        class MssqlDtView {
            @Column({ type: "datetime" })
            createdAt: Date

            @ViewColumn()
            label: string
        }

        const mssqlDataSource = new DataSource({
            type: "mssql",
            entities: [MssqlDtView],
        })
        await (
            mssqlDataSource as unknown as { buildMetadatas(): Promise<void> }
        ).buildMetadatas()

        const qb = mssqlDataSource
            .createQueryBuilder(MssqlDtView, "v")
            .leftJoin("other", "o", "1 = 1")
        const countExpr = (
            qb as unknown as { computeCountExpression(): string }
        ).computeCountExpression()

        expect(countExpr).to.include("CONVERT(NVARCHAR(40)")
        expect(countExpr).to.include(", 121)")
        expect(countExpr).to.include("~p")
    })
})
