import "reflect-metadata"
import { expect } from "chai"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import type { DataSource } from "../../../../../src/data-source/DataSource"
import { Category } from "./entity/Category"
import { Post } from "./entity/Post"
import { Tag } from "./entity/Tag"

// https://github.com/typeorm/typeorm/issues/13152
describe("relations > many-to-many > soft-deleted junction rows", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
            disabledDrivers: ["spanner"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const categoryNames = async (
        dataSource: DataSource,
        postId: number,
        withDeleted: boolean,
    ) => {
        const post = await dataSource.manager.findOneOrFail(Post, {
            where: { id: postId },
            relations: { categories: true },
            withDeleted,
        })
        return post.categories!.map((category) => category.name).sort()
    }

    const postTitles = async (
        dataSource: DataSource,
        categoryId: number,
        withDeleted: boolean,
    ) => {
        const category = await dataSource.manager.findOneOrFail(Category, {
            where: { id: categoryId },
            relations: { posts: true },
            withDeleted,
        })
        return category.posts.map((post) => post.title).sort()
    }

    const saveCategories = (dataSource: DataSource, names: string[]) =>
        dataSource.manager.save(
            Category,
            names.map((name) => ({ name })),
        )

    it("should keep the junction rows of soft-deleted related entities when the owner is saved", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const [a, b] = await saveCategories(dataSource, ["a", "b"])
                const post = await dataSource.manager.save(Post, {
                    title: "post",
                    categories: [a, b],
                })
                await dataSource.manager.softDelete(Category, b.id)

                const loaded = await dataSource.manager.findOneOrFail(Post, {
                    where: { id: post.id },
                    relations: { categories: true },
                })
                expect(loaded.categories!.map((c) => c.name)).to.eql(["a"])
                loaded.title = "renamed"
                await dataSource.manager.save(Post, loaded)

                expect(await categoryNames(dataSource, post.id, true)).to.eql([
                    "a",
                    "b",
                ])

                await dataSource.manager.restore(Category, b.id)
                expect(await categoryNames(dataSource, post.id, false)).to.eql([
                    "a",
                    "b",
                ])
            }),
        ))

    it("should keep the junction rows of soft-deleted related entities when the inverse side is saved", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const category = await dataSource.manager.save(Category, {
                    name: "category",
                })
                const [, p2] = await dataSource.manager.save(Post, [
                    { title: "p1", categories: [category] },
                    { title: "p2", categories: [category] },
                ])
                await dataSource.manager.softDelete(Post, p2.id)

                const loaded = await dataSource.manager.findOneOrFail(
                    Category,
                    {
                        where: { id: category.id },
                        relations: { posts: true },
                    },
                )
                expect(loaded.posts.map((p) => p.title)).to.eql(["p1"])
                loaded.name = "renamed"
                await dataSource.manager.save(Category, loaded)

                expect(await postTitles(dataSource, category.id, true)).to.eql([
                    "p1",
                    "p2",
                ])

                await dataSource.manager.restore(Post, p2.id)
                expect(await postTitles(dataSource, category.id, false)).to.eql(
                    ["p1", "p2"],
                )
            }),
        ))

    it("should insert and remove active related entities and leave the soft-deleted junction row untouched", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const [a, b, c, d] = await saveCategories(dataSource, [
                    "a",
                    "b",
                    "c",
                    "d",
                ])
                const post = await dataSource.manager.save(Post, {
                    title: "post",
                    categories: [a, b, c],
                })
                await dataSource.manager.softDelete(Category, c.id)

                const loaded = await dataSource.manager.findOneOrFail(Post, {
                    where: { id: post.id },
                    relations: { categories: true },
                })
                loaded.categories = [
                    loaded.categories!.find(
                        (category) => category.id === b.id,
                    )!,
                    d,
                ]
                await dataSource.manager.save(Post, loaded)

                expect(await categoryNames(dataSource, post.id, false)).to.eql([
                    "b",
                    "d",
                ])
                expect(await categoryNames(dataSource, post.id, true)).to.eql([
                    "b",
                    "c",
                    "d",
                ])

                await dataSource.manager.restore(Category, c.id)
                expect(await categoryNames(dataSource, post.id, false)).to.eql([
                    "b",
                    "c",
                    "d",
                ])
            }),
        ))

    it("should remove only the junction rows of active related entities when the relation is set to an empty array", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const [a, b] = await saveCategories(dataSource, ["a", "b"])
                const post = await dataSource.manager.save(Post, {
                    title: "post",
                    categories: [a, b],
                })
                await dataSource.manager.softDelete(Category, b.id)

                const loaded = await dataSource.manager.findOneOrFail(Post, {
                    where: { id: post.id },
                    relations: { categories: true },
                })
                loaded.categories = []
                await dataSource.manager.save(Post, loaded)

                expect(await categoryNames(dataSource, post.id, true)).to.eql([
                    "b",
                ])
            }),
        ))

    it("should remove only the junction rows of active related entities when the relation is set to null", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const [a, b] = await saveCategories(dataSource, ["a", "b"])
                const post = await dataSource.manager.save(Post, {
                    title: "post",
                    categories: [a, b],
                })
                await dataSource.manager.softDelete(Category, b.id)

                const loaded = await dataSource.manager.findOneOrFail(Post, {
                    where: { id: post.id },
                    relations: { categories: true },
                })
                loaded.categories = null
                await dataSource.manager.save(Post, loaded)

                expect(await categoryNames(dataSource, post.id, true)).to.eql([
                    "b",
                ])
            }),
        ))

    it("should not touch the junction rows when the relation is not loaded", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const [a, b] = await saveCategories(dataSource, ["a", "b"])
                const post = await dataSource.manager.save(Post, {
                    title: "post",
                    categories: [a, b],
                })
                await dataSource.manager.softDelete(Category, b.id)

                await dataSource.manager.save(Post, {
                    id: post.id,
                    title: "renamed",
                })

                expect(await categoryNames(dataSource, post.id, true)).to.eql([
                    "a",
                    "b",
                ])
            }),
        ))

    it("should remove all the junction rows, soft-deleted included, when the owner is removed", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const [a, b] = await saveCategories(dataSource, ["a", "b"])
                const post = await dataSource.manager.save(Post, {
                    title: "post",
                    categories: [a, b],
                })
                await dataSource.manager.softDelete(Category, b.id)

                const loaded = await dataSource.manager.findOneOrFail(Post, {
                    where: { id: post.id },
                    relations: { categories: true },
                })
                await dataSource.manager.remove(Post, loaded)
                await dataSource.manager.restore(Category, b.id)

                expect(await postTitles(dataSource, a.id, true)).to.eql([])
                expect(await postTitles(dataSource, b.id, true)).to.eql([])
            }),
        ))

    it("should not insert again the junction rows of soft-deleted entities loaded with withDeleted", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const [a, b] = await saveCategories(dataSource, ["a", "b"])
                const post = await dataSource.manager.save(Post, {
                    title: "post",
                    categories: [a, b],
                })
                await dataSource.manager.softDelete(Category, b.id)

                const loaded = await dataSource.manager.findOneOrFail(Post, {
                    where: { id: post.id },
                    relations: { categories: true },
                    withDeleted: true,
                })
                expect(loaded.categories!.map((c) => c.name).sort()).to.eql([
                    "a",
                    "b",
                ])
                loaded.title = "renamed"
                await dataSource.manager.save(Post, loaded)

                expect(await categoryNames(dataSource, post.id, true)).to.eql([
                    "a",
                    "b",
                ])
            }),
        ))

    it("should keep the soft-deleted junction rows of every owner saved in the same call", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const [a, b, c] = await saveCategories(dataSource, [
                    "a",
                    "b",
                    "c",
                ])
                const [post1, post2] = await dataSource.manager.save(Post, [
                    { title: "post1", categories: [a, b] },
                    { title: "post2", categories: [a, c] },
                ])
                await dataSource.manager.softDelete(Category, [b.id, c.id])

                const loaded = await dataSource.manager.find(Post, {
                    relations: { categories: true },
                    order: { id: "ASC" },
                })
                for (const post of loaded) post.title += " renamed"
                await dataSource.manager.save(Post, loaded)

                expect(await categoryNames(dataSource, post1.id, true)).to.eql([
                    "a",
                    "b",
                ])
                expect(await categoryNames(dataSource, post2.id, true)).to.eql([
                    "a",
                    "c",
                ])
            }),
        ))

    it("should keep the junction rows of soft-deleted entities with a composite primary key", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const tags = await dataSource.manager.save(Tag, [
                    { scope: "s", name: "x" },
                    { scope: "s", name: "y" },
                    { scope: "t", name: "y" },
                ])
                const post = await dataSource.manager.save(Post, {
                    title: "post",
                    tags,
                })
                await dataSource.manager.softDelete(Tag, {
                    scope: "s",
                    name: "y",
                })

                const loaded = await dataSource.manager.findOneOrFail(Post, {
                    where: { id: post.id },
                    relations: { tags: true },
                })
                expect(loaded.tags).to.have.length(2)
                loaded.title = "renamed"
                await dataSource.manager.save(Post, loaded)

                const withDeleted = await dataSource.manager.findOneOrFail(
                    Post,
                    {
                        where: { id: post.id },
                        relations: { tags: true },
                        withDeleted: true,
                    },
                )
                expect(
                    withDeleted.tags.map((tag) => tag.scope + tag.name).sort(),
                ).to.eql(["sx", "sy", "ty"])
            }),
        ))
})
