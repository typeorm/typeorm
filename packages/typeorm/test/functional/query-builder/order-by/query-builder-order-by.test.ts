import "reflect-metadata"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { expect } from "chai"
import { Post } from "./entity/Post"
import { Comment } from "./entity/Comment"
import { DriverUtils } from "../../../../src/driver/DriverUtils"
import { SelectQueryBuilder } from "../../../../src/query-builder/SelectQueryBuilder"

class TestSelectQueryBuilder extends SelectQueryBuilder<Post> {
    replaceAliasColumnsForDistinctSelectForTest(
        orderCriteria: string,
        parentAlias: string,
    ) {
        return this.replaceAliasColumnsForDistinctSelect(
            orderCriteria,
            parentAlias,
        )
    }
}

describe("query builder > order-by", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            disabledDrivers: ["spanner"],
            entities: [__dirname + "/entity/*{.js,.ts}"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should be always in right order(default order)", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const post1 = new Post()
                post1.myOrder = 1

                const post2 = new Post()
                post2.myOrder = 2
                await dataSource.manager.save([post1, post2])

                const loadedPost = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .getOneOrFail()

                expect(loadedPost.myOrder).to.be.equal(2)
            }),
        ))

    it("should be always in right order(custom order)", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const post1 = new Post()
                post1.myOrder = 1

                const post2 = new Post()
                post2.myOrder = 2
                await dataSource.manager.save([post1, post2])

                const loadedPost = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .addOrderBy("post.myOrder", "ASC")
                    .getOneOrFail()

                expect(loadedPost.myOrder).to.be.equal(1)
            }),
        ))

    it("should be always in right order(custom order)", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                if (!(dataSource.driver.options.type === "postgres"))
                    // NULLS FIRST / LAST only supported by postgres
                    return

                const post1 = new Post()
                post1.myOrder = 1

                const post2 = new Post()
                post2.myOrder = 2
                await dataSource.manager.save([post1, post2])

                const loadedPost1 = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .addOrderBy("post.myOrder", "ASC", "NULLS FIRST")
                    .getOneOrFail()

                expect(loadedPost1.myOrder).to.be.equal(1)

                const loadedPost2 = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .addOrderBy("post.myOrder", "ASC", "NULLS LAST")
                    .getOneOrFail()

                expect(loadedPost2.myOrder).to.be.equal(1)
            }),
        ))

    it("should be always in right order(custom order)", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                if (!DriverUtils.isMySQLFamily(dataSource.driver))
                    // IS NULL / IS NOT NULL only supported by mysql
                    return

                const post1 = new Post()
                post1.myOrder = 1

                const post2 = new Post()
                post2.myOrder = 2
                await dataSource.manager.save([post1, post2])

                const loadedPost1 = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .addOrderBy("post.myOrder IS NULL", "ASC")
                    .getOneOrFail()

                expect(loadedPost1.myOrder).to.be.equal(1)

                const loadedPost2 = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .addOrderBy("post.myOrder IS NOT NULL", "ASC")
                    .getOneOrFail()

                expect(loadedPost2.myOrder).to.be.equal(1)
            }),
        ))

    it("should be able to order by sql statement", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                if (!DriverUtils.isMySQLFamily(dataSource.driver)) return // DIV statement does not supported by all drivers

                const post1 = new Post()
                post1.myOrder = 1
                post1.num1 = 10
                post1.num2 = 5

                const post2 = new Post()
                post2.myOrder = 2
                post2.num1 = 10
                post2.num2 = 2
                await dataSource.manager.save([post1, post2])

                const loadedPost1 = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .orderBy("post.num1 DIV post.num2")
                    .getOneOrFail()

                expect(loadedPost1.num1).to.be.equal(10)
                expect(loadedPost1.num2).to.be.equal(5)

                const loadedPost2 = await dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .orderBy("post.num1 DIV post.num2", "DESC")
                    .getOneOrFail()

                expect(loadedPost2.num1).to.be.equal(10)
                expect(loadedPost2.num2).to.be.equal(2)
            }),
        ))

    it("should order by joined entity column using database column name without pagination", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepository = dataSource.getRepository(Post)
                const commentRepository = dataSource.getRepository(Comment)

                for (let i = 0; i < 5; i++) {
                    const post = new Post()
                    post.myOrder = i
                    await postRepository.save(post)

                    const comment = new Comment()
                    comment.text = `comment-${i}`
                    comment.postId = post.id
                    await commentRepository.save(comment)
                }

                const query = commentRepository
                    .createQueryBuilder("comment")
                    .leftJoinAndSelect("comment.post", "post")
                    .addOrderBy("post.created_at", "ASC")

                const result = await query.getMany()

                expect(result).to.have.lengthOf(5)
                expect(result[0].post).to.not.be.undefined
            }),
        ))

    it("should order by joined entity column using database column name with pagination", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepository = dataSource.getRepository(Post)
                const commentRepository = dataSource.getRepository(Comment)

                for (let i = 0; i < 20; i++) {
                    const post = new Post()
                    post.myOrder = i
                    await postRepository.save(post)

                    const comment = new Comment()
                    comment.text = `comment-${i}`
                    comment.postId = post.id
                    await commentRepository.save(comment)
                }

                const query = commentRepository
                    .createQueryBuilder("comment")
                    .leftJoinAndSelect("comment.post", "post")
                    .addOrderBy("post.created_at", "ASC")
                    .skip(0)
                    .take(10)

                const result = await query.getMany()

                expect(result).to.have.lengthOf(10)
                expect(result[0].post).to.not.be.undefined
            }),
        ))

    it("should order by joined entity column using property name without pagination", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepository = dataSource.getRepository(Post)
                const commentRepository = dataSource.getRepository(Comment)

                for (let i = 0; i < 5; i++) {
                    const post = new Post()
                    post.myOrder = i
                    await postRepository.save(post)

                    const comment = new Comment()
                    comment.text = `comment-${i}`
                    comment.postId = post.id
                    await commentRepository.save(comment)
                }

                const query = commentRepository
                    .createQueryBuilder("comment")
                    .leftJoinAndSelect("comment.post", "post")
                    .addOrderBy("post.createdAt", "ASC")

                const result = await query.getMany()

                expect(result).to.have.lengthOf(5)
                expect(result[0].post).to.not.be.undefined
            }),
        ))

    it("should order by joined entity column using property name with pagination", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const postRepository = dataSource.getRepository(Post)
                const commentRepository = dataSource.getRepository(Comment)

                for (let i = 0; i < 20; i++) {
                    const post = new Post()
                    post.myOrder = i
                    await postRepository.save(post)

                    const comment = new Comment()
                    comment.text = `comment-${i}`
                    comment.postId = post.id
                    await commentRepository.save(comment)
                }

                const query = commentRepository
                    .createQueryBuilder("comment")
                    .leftJoinAndSelect("comment.post", "post")
                    .addOrderBy("post.createdAt", "ASC")
                    .skip(0)
                    .take(10)

                const result = await query.getMany()

                expect(result).to.have.lengthOf(10)
                expect(result[0].post).to.not.be.undefined
            }),
        ))

    describe("expression-based orderBy", () => {
        const titleLength = (dataSource: DataSource): string => {
            switch (dataSource.options.type) {
                case "mssql":
                    return "LEN([post].[title])"
                case "mysql":
                case "mariadb":
                    return "CHAR_LENGTH(`post`.`title`)"
                default:
                    return 'LENGTH("post"."title")'
            }
        }
        const aliasNameWithEscapedDelimiter = (
            dataSource: DataSource,
        ): string => {
            switch (dataSource.options.type) {
                case "mssql":
                    return "post]alias"
                case "mysql":
                case "mariadb":
                    return "post`alias"
                default:
                    return 'post"alias'
            }
        }

        it("should allow expression-based orderBy keys with explicit direction", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const short = new Post()
                    short.myOrder = 1
                    short.title = "hi"

                    const long = new Post()
                    long.myOrder = 2
                    long.title = "hello world"
                    await dataSource.manager.save([short, long])

                    const loadedPosts = await dataSource.manager
                        .createQueryBuilder(Post, "post")
                        .orderBy(titleLength(dataSource), "DESC")
                        .getMany()

                    expect(loadedPosts[0].title).to.be.equal("hello world")
                    expect(loadedPosts[1].title).to.be.equal("hi")
                }),
            ))

        it("should allow expression-based orderBy keys without explicit direction", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const short = new Post()
                    short.myOrder = 1
                    short.title = "hi"

                    const long = new Post()
                    long.myOrder = 2
                    long.title = "hello world"
                    await dataSource.manager.save([short, long])

                    const loadedPosts = await dataSource.manager
                        .createQueryBuilder(Post, "post")
                        .orderBy(titleLength(dataSource))
                        .getMany()

                    // default direction is ASC
                    expect(loadedPosts[0].title).to.be.equal("hi")
                    expect(loadedPosts[1].title).to.be.equal("hello world")
                }),
            ))

        it("should allow multi-column expression orderBy combined with a join and pagination", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const postRepository = dataSource.getRepository(Post)
                    const commentRepository = dataSource.getRepository(Comment)

                    for (let i = 0; i < 5; i++) {
                        const post = new Post()
                        post.myOrder = i
                        post.num1 = i
                        post.num2 = 10 - 2 * i
                        await postRepository.save(post)

                        const comment = new Comment()
                        comment.text = `comment-${i}`
                        comment.postId = post.id
                        await commentRepository.save(comment)
                    }

                    // #11742: an ORDER BY expression referencing two qualified columns
                    // produces more than one "." in the order-by key. Combined
                    // with a join and take this goes through the distinct
                    // pagination path (createOrderByCombinedWithSelectExpression),
                    // which used to mangle the expression into invalid SQL.
                    const { entities } = await commentRepository
                        .createQueryBuilder("comment")
                        .leftJoinAndSelect("comment.post", "post")
                        .orderBy("post.num1 + post.num2", "ASC")
                        .take(3)
                        .getRawAndEntities()

                    expect(entities.map((comment) => comment.text)).to.eql([
                        "comment-4",
                        "comment-3",
                        "comment-2",
                    ])
                }),
            ))

        it("should allow multi-column expression orderBy with subquery join and pagination", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const postRepository = dataSource.getRepository(Post)
                    const commentRepository = dataSource.getRepository(Comment)

                    for (let i = 0; i < 5; i++) {
                        const post = new Post()
                        post.myOrder = i
                        post.num1 = i
                        post.num2 = 5 - i
                        await postRepository.save(post)

                        const comment = new Comment()
                        comment.text = `comment-${i}`
                        comment.postId = post.id
                        await commentRepository.save(comment)
                    }

                    // Subquery aliases do not have entity metadata. The
                    // expression rewriter should still rewrite their selected
                    // columns without reading Alias.metadata.
                    const { entities } = await postRepository
                        .createQueryBuilder("post")
                        .leftJoin(
                            (subQuery) =>
                                subQuery
                                    .select("comment_inner.postId", "post_id")
                                    .addSelect(
                                        "COUNT(comment_inner.id)",
                                        "total",
                                    )
                                    .from(Comment, "comment_inner")
                                    .groupBy("comment_inner.postId"),
                            "sub",
                            "sub.post_id = post.id",
                        )
                        .addSelect("sub.total", "sub_total")
                        .orderBy("post.num1 + sub.total", "ASC")
                        .take(3)
                        .getRawAndEntities()

                    expect(entities).to.have.lengthOf(3)
                }),
            ))

        it("should allow quoted expression orderBy combined with a join and pagination", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const postRepository = dataSource.getRepository(Post)
                    const commentRepository = dataSource.getRepository(Comment)

                    const short = new Post()
                    short.myOrder = 1
                    short.title = "hi"

                    const long = new Post()
                    long.myOrder = 2
                    long.title = "hello world"

                    await postRepository.save([short, long])

                    for (const post of [short, long]) {
                        const comment = new Comment()
                        comment.text = `comment-${post.id}`
                        comment.postId = post.id
                        await commentRepository.save(comment)
                    }

                    // #11742: quoted identifiers in ORDER BY expressions must
                    // also be rewritten for the outer distinct pagination query.
                    const { entities } = await commentRepository
                        .createQueryBuilder("comment")
                        .leftJoinAndSelect("comment.post", "post")
                        .orderBy(titleLength(dataSource), "DESC")
                        .take(1)
                        .getRawAndEntities()

                    expect(entities).to.have.lengthOf(1)
                    expect(entities[0].post.title).to.be.equal("hello world")
                }),
            ))

        it("should allow dollar-sign aliases in expression orderBy with pagination", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const postRepository = dataSource.getRepository(Post)
                    const commentRepository = dataSource.getRepository(Comment)

                    for (let i = 0; i < 5; i++) {
                        const post = new Post()
                        post.myOrder = i
                        post.num1 = i
                        await postRepository.save(post)

                        const comment = new Comment()
                        comment.text = `comment-${i}`
                        comment.postId = post.id
                        await commentRepository.save(comment)
                    }

                    // TypeORM aliases are arbitrary strings. A dollar sign in
                    // the alias should not prevent distinct pagination
                    // ORDER BY rewriting.
                    const { entities } = await commentRepository
                        .createQueryBuilder("comment")
                        .leftJoinAndSelect("comment.post", "post$")
                        .orderBy("post$.num1", "DESC")
                        .take(2)
                        .getRawAndEntities()

                    expect(entities).to.have.lengthOf(2)
                    expect(entities[0].post.num1).to.be.equal(4)
                    expect(entities[1].post.num1).to.be.equal(3)
                }),
            ))

        it("should reject unknown aliases in single-column orderBy with pagination", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const query = new TestSelectQueryBuilder(
                        dataSource.manager.createQueryBuilder(Post, "post"),
                    )

                    expect(() =>
                        query.replaceAliasColumnsForDistinctSelectForTest(
                            "missing.title",
                            "distinctAlias",
                        ),
                    ).to.throw(
                        '"missing" alias was not found. Maybe you forgot to join it?',
                    )
                }),
            ))

        it("should not rewrite alias references inside orderBy string literals", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const postRepository = dataSource.getRepository(Post)
                    const commentRepository = dataSource.getRepository(Comment)

                    const other = new Post()
                    other.myOrder = 1
                    other.title = "other"

                    const literal = new Post()
                    literal.myOrder = 2
                    literal.title = "post.title"

                    await postRepository.save([other, literal])

                    for (const post of [other, literal]) {
                        const comment = new Comment()
                        comment.text = `comment-${post.id}`
                        comment.postId = post.id
                        await commentRepository.save(comment)
                    }

                    // The column reference should be rewritten, but the same
                    // text inside the SQL string literal must stay literal.
                    const { entities } = await commentRepository
                        .createQueryBuilder("comment")
                        .leftJoinAndSelect("comment.post", "post")
                        .orderBy(
                            "CASE WHEN post.title = 'post.title' THEN 0 ELSE 1 END",
                            "ASC",
                        )
                        .addOrderBy("post.id", "ASC")
                        .take(1)
                        .getRawAndEntities()

                    expect(entities).to.have.lengthOf(1)
                    expect(entities[0].post.title).to.be.equal("post.title")
                }),
            ))

        it("should order joined pages by a mapped column with a hyphen", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const posts = dataSource.getRepository(Post)
                    await posts.save(
                        posts.create([
                            { myOrder: 1, sortRank: 20 },
                            { myOrder: 2, sortRank: 10 },
                        ]),
                    )

                    const page = await posts
                        .createQueryBuilder("post")
                        .leftJoin(
                            Comment,
                            "comment",
                            "comment.postId = post.id",
                        )
                        .orderBy("post.sort-rank", "ASC")
                        .take(1)
                        .getMany()

                    expect(page.map((post) => post.sortRank)).to.deep.equal([
                        10,
                    ])
                }),
            ))

        for (const delimiter of ["$$", "$label$"]) {
            it(`should preserve ${delimiter} string contents in paginated ordering`, async function () {
                const postgres = dataSources.filter(({ driver }) =>
                    DriverUtils.isPostgresFamily(driver),
                )
                if (postgres.length === 0) this.skip()

                await Promise.all(
                    postgres.map(async (dataSource) => {
                        const posts = dataSource.getRepository(Post)
                        await posts.save(
                            posts.create([
                                { myOrder: 1, title: "other" },
                                { myOrder: 2, title: " post.title " },
                            ]),
                        )

                        const page = await posts
                            .createQueryBuilder("post")
                            .leftJoin(
                                Comment,
                                "comment",
                                "comment.postId = post.id",
                            )
                            .orderBy(
                                `CASE WHEN post.title = ${delimiter} post.title ${delimiter} THEN 0 ELSE 1 END`,
                            )
                            .addOrderBy("post.id", "ASC")
                            .take(1)
                            .getMany()

                        expect(page.map((post) => post.title)).to.deep.equal([
                            " post.title ",
                        ])
                    }),
                )
            })
        }

        it("should not rewrite alias references after backslash-escaped quotes inside orderBy string literals", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const query = new TestSelectQueryBuilder(
                        dataSource.manager.createQueryBuilder(Post, "post"),
                    )
                    const parentAlias = "distinctAlias"
                    const rewritten =
                        query.replaceAliasColumnsForDistinctSelectForTest(
                            "CASE WHEN post.title = 'it\\'s post.title' THEN post.num1 ELSE post.num2 END",
                            parentAlias,
                        )
                    const reference = (column: string) =>
                        dataSource.driver.escape(parentAlias) +
                        "." +
                        dataSource.driver.escape(
                            DriverUtils.buildAlias(
                                dataSource.driver,
                                undefined,
                                "post",
                                column,
                            ),
                        )

                    expect(rewritten).to.be.equal(
                        `CASE WHEN ${reference(
                            "title",
                        )} = 'it\\'s post.title' THEN ${reference(
                            "num1",
                        )} ELSE ${reference("num2")} END`,
                    )
                }),
            ))

        it("should not rewrite alias references inside orderBy parameter placeholders", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const postRepository = dataSource.getRepository(Post)
                    const commentRepository = dataSource.getRepository(Comment)

                    const other = new Post()
                    other.myOrder = 1
                    other.title = "other"

                    const target = new Post()
                    target.myOrder = 2
                    target.title = "target"

                    await postRepository.save([other, target])

                    for (const post of [other, target]) {
                        const comment = new Comment()
                        comment.text = `comment-${post.id}`
                        comment.postId = post.id
                        await commentRepository.save(comment)
                    }

                    // The column reference should be rewritten, but the
                    // dotted parameter placeholder name must stay intact.
                    const { entities } = await commentRepository
                        .createQueryBuilder("comment")
                        .leftJoinAndSelect("comment.post", "post")
                        .orderBy(
                            "CASE WHEN post.title = :post.title THEN 0 ELSE 1 END",
                            "ASC",
                        )
                        .setParameter("post.title", "target")
                        .addOrderBy("post.id", "ASC")
                        .take(1)
                        .getRawAndEntities()

                    expect(entities).to.have.lengthOf(1)
                    expect(entities[0].post.title).to.be.equal("target")
                }),
            ))

        it("should rewrite quoted identifiers containing escaped delimiter characters", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const aliasName = aliasNameWithEscapedDelimiter(dataSource)
                    const query = new TestSelectQueryBuilder(
                        dataSource.manager.createQueryBuilder(Post, aliasName),
                    )
                    const parentAlias = "distinctAlias"
                    const orderCriteria =
                        dataSource.driver.escape(aliasName) +
                        "." +
                        dataSource.driver.escape("title")

                    const rewritten =
                        query.replaceAliasColumnsForDistinctSelectForTest(
                            orderCriteria,
                            parentAlias,
                        )

                    expect(rewritten).to.be.equal(
                        dataSource.driver.escape(parentAlias) +
                            "." +
                            dataSource.driver.escape(
                                DriverUtils.buildAlias(
                                    dataSource.driver,
                                    undefined,
                                    aliasName,
                                    "title",
                                ),
                            ),
                    )
                }),
            ))
    })

    it("should properly escape column names or aliases in order by", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                for (let i = 0; i < 5; i++) {
                    const post = new Post()
                    post.myOrder = i
                    await dataSource.manager.save(post)
                }

                const query = dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .select("post.id", "postId")
                    .addSelect("COUNT(*)", "count")
                    .groupBy("post.id")
                    .orderBy("count", "DESC")

                expect(query.getSql()).to.contain(
                    "ORDER BY " + dataSource.driver.escape("count") + " DESC",
                )
                const result = await query.getRawMany()
                expect(result.length).to.be.equal(5)
            }),
        ))

    it("should not produce 'undefined' in SQL when orderBy object shorthand omits nulls", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const query = dataSource.manager
                    .createQueryBuilder(Post, "post")
                    .orderBy({ "post.myOrder": { order: "ASC" } })

                const sql = query.getSql()
                expect(sql).to.not.include("undefined")
                expect(sql).to.include("ORDER BY")
            }),
        ))
})
