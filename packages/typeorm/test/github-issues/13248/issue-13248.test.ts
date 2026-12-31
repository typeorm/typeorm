import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../utils/test-utils"
import { Entity } from "../../../src/decorator/entity/Entity"
import { PrimaryGeneratedColumn } from "../../../src/decorator/columns/PrimaryGeneratedColumn"
import { Column } from "../../../src/decorator/columns/Column"
import { ManyToOne } from "../../../src/decorator/relations/ManyToOne"
import { OneToMany } from "../../../src/decorator/relations/OneToMany"

@Entity()
class Author {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string

    @OneToMany(() => Post, (post) => post.author)
    posts: Post[]
}

@Entity()
class Post {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @ManyToOne(() => Author, (author) => author.posts)
    author: Author
}

describe("github issues > #13248 relationLoadStrategy query with partial select", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Author, Post],
            enabledDrivers: ["better-sqlite3", "sqljs"],
            schemaCreate: true,
            dropSchema: true,
        })
    })

    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const setup = async (dataSource: DataSource) => {
        const author = await dataSource.getRepository(Author).save({
            name: "Ann",
        })
        await dataSource
            .getRepository(Post)
            .save({ title: "Hello", author })
    }

    it("loads a many-to-one relation when the parent primary key is not selected", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await setup(dataSource)
                const repository = dataSource.getRepository(Post)

                const join = await repository.find({
                    select: { title: true, author: { name: true } },
                    relations: { author: true },
                    relationLoadStrategy: "join",
                })
                const query = await repository.find({
                    select: { title: true, author: { name: true } },
                    relations: { author: true },
                    relationLoadStrategy: "query",
                })

                expect(query).to.deep.equal(join)
                expect(query).to.deep.equal([
                    { title: "Hello", author: { name: "Ann" } },
                ])
                expect(query[0]).not.to.have.property("id")
            }),
        ))

    it("loads a one-to-many relation when the child primary key is not selected", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await setup(dataSource)
                const repository = dataSource.getRepository(Author)

                const join = await repository.find({
                    select: { id: true, posts: { title: true } },
                    relations: { posts: true },
                    relationLoadStrategy: "join",
                })
                const query = await repository.find({
                    select: { id: true, posts: { title: true } },
                    relations: { posts: true },
                    relationLoadStrategy: "query",
                })

                expect(query).to.deep.equal(join)
                expect(query).to.deep.equal([
                    { id: 1, posts: [{ title: "Hello" }] },
                ])
                expect(query[0].posts[0]).not.to.have.property("id")
            }),
        ))

    it("loads relations when both primary keys are omitted from the selection", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await setup(dataSource)
                const repository = dataSource.getRepository(Author)

                const join = await repository.find({
                    select: { name: true, posts: { title: true } },
                    relations: { posts: true },
                    relationLoadStrategy: "join",
                })
                const query = await repository.find({
                    select: { name: true, posts: { title: true } },
                    relations: { posts: true },
                    relationLoadStrategy: "query",
                })

                expect(query).to.deep.equal(join)
                expect(query).to.deep.equal([
                    { name: "Ann", posts: [{ title: "Hello" }] },
                ])
                expect(query[0]).not.to.have.property("id")
                expect(query[0].posts[0]).not.to.have.property("id")
            }),
        ))
})
