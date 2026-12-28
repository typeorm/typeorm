import "reflect-metadata"
import type { DataSource } from "../../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { Post } from "./entity/Post"
import { Counters } from "./entity/Counters"
import { expect } from "chai"
import { Color } from "./entity/Color"
import { Gallery, Image } from "./entity/Gallery"

describe("mongodb > array columns", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Post, Counters],
            enabledDrivers: ["mongodb"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should insert / update array columns correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepository = dataSource.getRepository(Post)

                // save a post
                const post = new Post()
                post.title = "Post"
                post.names = ["umed", "dima", "bakhrom"]
                post.numbers = [1, 0, 1]
                post.booleans = [true, false, false]
                post.counters = [
                    new Counters(1, "number #1", new Color("red")),
                    new Counters(2, "number #2", new Color("green")),
                    new Counters(3, "number #3", new Color("blue")),
                ]
                post.other1 = []
                await postRepository.save(post)

                // check saved post
                const loadedPost = await postRepository.findOneByOrFail({
                    title: "Post",
                })

                expect(loadedPost.names).to.be.not.empty
                expect(loadedPost.numbers).to.be.not.empty
                expect(loadedPost.booleans).to.be.not.empty
                expect(loadedPost.counters).to.be.not.empty
                loadedPost.other1.length.should.be.equal(0)
                expect(loadedPost.other2).to.be.undefined

                loadedPost.names[0].should.be.equal("umed")
                loadedPost.names[1].should.be.equal("dima")
                loadedPost.names[2].should.be.equal("bakhrom")

                loadedPost.numbers[0].should.be.equal(1)
                loadedPost.numbers[1].should.be.equal(0)
                loadedPost.numbers[2].should.be.equal(1)

                loadedPost.booleans[0].should.be.equal(true)
                loadedPost.booleans[1].should.be.equal(false)
                loadedPost.booleans[2].should.be.equal(false)

                loadedPost.counters[0].should.be.instanceOf(Counters)
                loadedPost.counters[1].should.be.instanceOf(Counters)
                loadedPost.counters[2].should.be.instanceOf(Counters)

                loadedPost.counters[0].likes.should.be.equal(1)
                loadedPost.counters[1].likes.should.be.equal(2)
                loadedPost.counters[2].likes.should.be.equal(3)

                loadedPost.counters[0].text.should.be.equal("number #1")
                loadedPost.counters[1].text.should.be.equal("number #2")
                loadedPost.counters[2].text.should.be.equal("number #3")

                loadedPost.counters[0].color.should.be.instanceOf(Color)
                loadedPost.counters[1].color.should.be.instanceOf(Color)
                loadedPost.counters[2].color.should.be.instanceOf(Color)

                loadedPost.counters[0].color.name.should.be.equal("red")
                loadedPost.counters[1].color.name.should.be.equal("green")
                loadedPost.counters[2].color.name.should.be.equal("blue")

                // now update the post
                post.names = ["umed!", "dima!", "bakhrom!"]
                post.numbers = [11, 10, 11]
                post.booleans = [true, true, true]
                post.counters = [
                    new Counters(11, "number #11", new Color("yellow")),
                    new Counters(12, "number #12", new Color("blue")),
                ]
                post.other1 = [new Counters(0, "other", new Color("red"))]
                await postRepository.save(post)

                // now load updated post
                const loadedUpdatedPost = await postRepository.findOneByOrFail({
                    title: "Post",
                })

                expect(loadedUpdatedPost.names).to.be.not.empty
                expect(loadedUpdatedPost.numbers).to.be.not.empty
                expect(loadedUpdatedPost.booleans).to.be.not.empty
                expect(loadedUpdatedPost.counters).to.be.not.empty
                expect(loadedUpdatedPost.other1).to.be.not.empty
                expect(loadedUpdatedPost.other2).to.be.undefined

                loadedUpdatedPost.names[0].should.be.equal("umed!")
                loadedUpdatedPost.names[1].should.be.equal("dima!")
                loadedUpdatedPost.names[2].should.be.equal("bakhrom!")

                loadedUpdatedPost.numbers[0].should.be.equal(11)
                loadedUpdatedPost.numbers[1].should.be.equal(10)
                loadedUpdatedPost.numbers[2].should.be.equal(11)

                loadedUpdatedPost.booleans[0].should.be.equal(true)
                loadedUpdatedPost.booleans[1].should.be.equal(true)
                loadedUpdatedPost.booleans[2].should.be.equal(true)

                loadedUpdatedPost.counters[0].should.be.instanceOf(Counters)
                loadedUpdatedPost.counters[1].should.be.instanceOf(Counters)

                loadedUpdatedPost.counters[0].likes.should.be.equal(11)
                loadedUpdatedPost.counters[1].likes.should.be.equal(12)

                loadedUpdatedPost.counters[0].text.should.be.equal("number #11")
                loadedUpdatedPost.counters[1].text.should.be.equal("number #12")

                loadedUpdatedPost.counters[0].color.should.be.instanceOf(Color)
                loadedUpdatedPost.counters[1].color.should.be.instanceOf(Color)

                loadedUpdatedPost.counters[0].color.name.should.be.equal(
                    "yellow",
                )
                loadedUpdatedPost.counters[1].color.name.should.be.equal("blue")

                loadedUpdatedPost.other1[0].should.be.instanceOf(Counters)
                loadedUpdatedPost.other1[0].likes.should.be.equal(0)
                loadedUpdatedPost.other1[0].text.should.be.equal("other")
                loadedUpdatedPost.other1[0].color.should.be.instanceOf(Color)
                loadedUpdatedPost.other1[0].color.name.should.be.equal("red")
            }),
        ))

    // GitHub issue #10391
    it("should save embedded arrays of entities created from plain objects", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepository = dataSource.getRepository(Post)

                const post = postRepository.create({
                    title: "Post",
                    counters: [
                        { likes: 1, text: "number #1", color: { name: "red" } },
                        { likes: 2, text: "number #2" },
                    ],
                    other1: [],
                    gallery: {
                        name: "Gallery",
                        images: [
                            { url: "a.png", colors: [{ name: "blue" }] },
                            { url: "b.png", colors: [] },
                        ],
                    },
                })
                expect(post.counters[0]).to.be.instanceOf(Counters)
                expect(post.counters[0].color).to.be.instanceOf(Color)
                expect(post.gallery).to.be.instanceOf(Gallery)
                expect(post.gallery.images[0]).to.be.instanceOf(Image)
                expect(post.gallery.images[0].colors[0]).to.be.instanceOf(Color)
                await postRepository.save(post)

                const loadedPost = await postRepository.findOneByOrFail({
                    title: "Post",
                })
                expect(loadedPost.counters).to.have.length(2)
                expect(loadedPost.counters[0]).to.deep.equal({
                    likes: 1,
                    text: "number #1",
                    color: { name: "red" },
                })
                expect(loadedPost.counters[1].text).to.equal("number #2")
                expect(loadedPost.other1).to.deep.equal([])
                expect(loadedPost.other2).to.equal(undefined)
                expect(loadedPost.gallery.name).to.equal("Gallery")
                expect(loadedPost.gallery.images).to.deep.equal([
                    { url: "a.png", colors: [{ name: "blue" }] },
                    { url: "b.png", colors: [] },
                ])
            }),
        ))

    it("should replace embedded arrays when merging", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepository = dataSource.getRepository(Post)
                const post = await postRepository.save(
                    postRepository.create({
                        title: "Post",
                        counters: [
                            { likes: 1, text: "number #1" },
                            { likes: 2, text: "number #2" },
                        ],
                        other1: [{ likes: 3, text: "number #3" }],
                    }),
                )

                postRepository.merge(post, {
                    counters: [{ likes: 4, text: "number #4" }],
                })
                await postRepository.save(post)

                const loadedPost = await postRepository.findOneByOrFail({
                    title: "Post",
                })
                expect(
                    loadedPost.counters.map(({ likes }) => likes),
                ).to.deep.equal([4])
                expect(
                    loadedPost.other1.map(({ likes }) => likes),
                ).to.deep.equal([3])
            }),
        ))

    it("should retrieve arrays from the column metadata", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const post = new Post()
                post.title = "Post"
                post.names = ["umed", "dima", "bakhrom"]
                post.numbers = [1, 0, 1]
                post.booleans = [true, false, false]
                post.counters = [
                    new Counters(1, "number #1", new Color("yellow")),
                    new Counters(2, "number #2", new Color("blue")),
                    new Counters(3, "number #3", new Color("green")),
                ]
                post.other1 = []

                const column = dataSource
                    .getMetadata(Post)
                    .columns.find((c) => c.propertyPath === "counters.text")!

                const value = column.getEntityValue(post)

                expect(value).to.eql(["number #1", "number #2", "number #3"])
            }),
        ))
})
