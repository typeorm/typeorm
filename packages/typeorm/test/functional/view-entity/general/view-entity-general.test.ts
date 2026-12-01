import "../../../utils/test-setup"
import { expect } from "chai"
import { Album } from "./entity/Album"
import { Category } from "./entity/Category"
import type { DataSource } from "../../../../src"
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
})
