import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Category } from "./entity/Category"
import { Post } from "./entity/Post"
import { Author } from "./entity/Author"
import { Book } from "./entity/Book"

describe("relations > orphaned row action soft-delete", () => {
    // -------------------------------------------------------------------------
    // Configuration
    // -------------------------------------------------------------------------

    // connect to db
    let dataSources: DataSource[] = []

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    // -------------------------------------------------------------------------
    // Specifications
    // -------------------------------------------------------------------------

    it("removing a Post from a Category", () =>
        Promise.all(
            dataSources.map(async (connection) => {
                const categoryRepository = connection.getRepository(Category)
                const postRepository = connection.getRepository(Post)

                const categoryToInsert = await categoryRepository.save(
                    new Category(),
                )
                categoryToInsert.posts = [new Post(), new Post()]

                await categoryRepository.save(categoryToInsert)
                const categoryId = categoryToInsert.id

                // Keep the first post
                const categoryToUpdate =
                    await categoryRepository.findOneByOrFail({
                        id: categoryId,
                    })
                categoryToUpdate.posts = categoryToInsert.posts.filter(
                    (p) => p.id === 1,
                )
                await categoryRepository.save(categoryToUpdate)

                // should retain a Post on the Category
                const category = await categoryRepository.findOneBy({
                    id: categoryId,
                })
                expect(category).to.not.be.null
                expect(category?.posts).to.have.lengthOf(1)
                expect(category?.posts[0].id).to.equal(1)

                // should mark orphaned Post as soft-deleted
                const postCount = await postRepository.count()
                expect(postCount).to.equal(1)
                const postCountIncludeDeleted = await postRepository.count({
                    withDeleted: true,
                })
                expect(postCountIncludeDeleted).to.equal(2)

                // should retain foreign keys on remaining Posts
                const postsWithoutForeignKeys = (
                    await postRepository.find()
                ).filter((p) => !p.categoryId)
                expect(postsWithoutForeignKeys).to.have.lengthOf(0)
            }),
        ))

    it("nullify fallback soft-deletes an orphan with a non-nullable FK and a delete date column", () =>
        Promise.all(
            dataSources.map(async (connection) => {
                const authorRepository = connection.getRepository(Author)
                const bookRepository = connection.getRepository(Book)

                const authorToInsert = await authorRepository.save(
                    new Author(),
                )
                authorToInsert.books = [new Book(), new Book()]
                await authorRepository.save(authorToInsert)

                const authorToUpdate =
                    await authorRepository.findOneByOrFail({
                        id: authorToInsert.id,
                    })
                authorToUpdate.books = authorToInsert.books.filter(
                    (book) => book.id === authorToInsert.books[0].id,
                )
                await authorRepository.save(authorToUpdate)

                // the orphaned Book must be soft-deleted, not hard-deleted
                expect(await bookRepository.count()).to.equal(1)
                expect(
                    await bookRepository.count({ withDeleted: true }),
                ).to.equal(2)
            }),
        ))
})
