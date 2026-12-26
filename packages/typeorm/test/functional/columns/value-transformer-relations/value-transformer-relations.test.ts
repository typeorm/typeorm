import { expect } from "chai"
import type { DataSource } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Author } from "./entity/Author"
import { Book } from "./entity/Book"
import { Tag } from "./entity/Tag"

// https://github.com/typeorm/typeorm/issues/10365
describe("columns > value-transformer > relations", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Author, Book, Tag],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should apply the referenced column transformer to join columns", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const author = await dataSource.manager.save(Author, {
                    id: "a1",
                    name: "Author",
                })
                const tag = await dataSource.manager.save(Tag, {
                    id: "t1",
                    name: "Tag",
                })
                await dataSource.manager.save(Book, {
                    title: "Book",
                    author,
                    tags: [tag],
                })

                const rawBook = await dataSource
                    .createQueryBuilder()
                    .select("book.authorId", "authorId")
                    .from("book", "book")
                    .getRawOne()
                expect(rawBook.authorId).to.equal("db_a1")

                const rawJunction = await dataSource
                    .createQueryBuilder()
                    .select("junction.tagId", "tagId")
                    .from("book_tags_tag", "junction")
                    .getRawOne()
                expect(rawJunction.tagId).to.equal("db_t1")

                const book = await dataSource.manager.findOneOrFail(Book, {
                    where: { title: "Book" },
                    relations: { author: true, tags: true },
                })
                expect(book.author).to.deep.equal({ id: "a1", name: "Author" })
                expect(book.tags).to.deep.equal([{ id: "t1", name: "Tag" }])
                expect(book.authorId).to.equal("a1")
                expect(book.tagIds).to.deep.equal(["t1"])
            }),
        ))

    it("should apply the referenced column transformer when updating relations", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.manager.save(Author, [
                    { id: "a1", name: "First" },
                    { id: "a2", name: "Second" },
                ])
                await dataSource.manager.save(Tag, [
                    { id: "t1", name: "First" },
                    { id: "t2", name: "Second" },
                ])
                const book = await dataSource.manager.save(Book, {
                    title: "Book",
                    author: { id: "a1" } as Author,
                    tags: [{ id: "t1" } as Tag],
                })

                const relationQueryBuilder = (relation: "author" | "tags") =>
                    dataSource
                        .createQueryBuilder()
                        .relation(Book, relation)
                        .of(book)
                await relationQueryBuilder("author").set("a2")
                await relationQueryBuilder("tags").add("t2")
                await relationQueryBuilder("tags").remove("t1")

                const loadedBook = await dataSource.manager.findOneOrFail(
                    Book,
                    {
                        where: {
                            author: { id: "a2" },
                            tags: { id: "t2" },
                        },
                        relations: { author: true, tags: true },
                    },
                )
                expect(loadedBook.author.id).to.equal("a2")
                expect(loadedBook.tags).to.deep.equal([
                    { id: "t2", name: "Second" },
                ])
            }),
        ))
})
