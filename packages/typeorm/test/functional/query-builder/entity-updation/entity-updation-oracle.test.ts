import { expect } from "chai"
import "reflect-metadata"
import {
    Column,
    DeleteDateColumn,
    Entity,
    PrimaryColumn,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
    VersionColumn,
} from "../../../../src"
import type { DataSource } from "../../../../src/data-source/DataSource"
import type { OracleDriver } from "../../../../src/driver/oracle/OracleDriver"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Photo } from "../soft-delete/entity/Photo"
import { User } from "../soft-delete/entity/User"
import { Post } from "./entity/Post"

@Entity("oracle_upd_named_post")
class NamedColumnPost {
    @PrimaryGeneratedColumn({ name: "item_id" })
    id: number

    @Column({ name: "post_title" })
    title: string

    @UpdateDateColumn({ name: "updated_at" })
    updatedAt: Date

    @VersionColumn({ name: "item_version" })
    version: number
}

@Entity("oracle_upd_plain_note")
class PlainNote {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @Column({ type: "varchar2", nullable: true })
    note: string | null
}

@Entity("oracle_upd_versioned_user")
class VersionedSoftDeleteUser {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string

    @UpdateDateColumn()
    updatedAt: Date

    @DeleteDateColumn({ type: "timestamp", nullable: true })
    deletedAt: Date | null

    @VersionColumn()
    version: number
}

@Entity("oracle_upd_composite_item")
class CompositeKeyItem {
    @PrimaryColumn({ name: "tenant_id" })
    tenantId: number

    @PrimaryColumn({ name: "item_code" })
    itemCode: string

    @Column({ name: "item_title" })
    title: string

    @UpdateDateColumn({ name: "updated_at" })
    updatedAt: Date

    @VersionColumn({ name: "item_version" })
    version: number
}

@Entity("oracle_upd_transformed_item")
class TransformedPkItem {
    @PrimaryColumn({
        type: "varchar2",
        length: 64,
        transformer: {
            to: (value: string) => value.replace(/^key:/, ""),
            from: (value: string) => `key:${value}`,
        },
    })
    id: string

    @Column()
    title: string

    @VersionColumn()
    version: number
}

// Regression for #13077 and #13081.
describe("query builder > Oracle update returning", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [
                Post,
                User,
                Photo,
                NamedColumnPost,
                PlainNote,
                VersionedSoftDeleteUser,
                CompositeKeyItem,
                TransformedPkItem,
            ],
            enabledDrivers: ["oracle"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const cases = [
        {
            name: "a single entity",
            select: (first: Post, _second: Post): Post | Post[] => first,
            redirect: false,
            raw: [2],
            versions: [2, 5],
            generatedMaps: 1,
        },
        {
            name: "a batch of entities",
            select: (first: Post, second: Post): Post | Post[] => [
                second,
                first,
            ],
            redirect: false,
            raw: [2, 6],
            versions: [2, 6],
            generatedMaps: 2,
        },
        {
            // the row updated is not the entity supplied, so the entity must keep its own values
            name: "an entity whose where clause was replaced",
            select: (first: Post, _second: Post): Post | Post[] => first,
            redirect: true,
            raw: [6],
            versions: [1, 5],
            generatedMaps: 1,
        },
    ]

    for (const testCase of cases) {
        it(`preserves custom output binds and reloads ${testCase.name}`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const repository = dataSource.getRepository(Post)
                    const [first, second] = await repository.save([
                        { title: "first", version: 1 },
                        { title: "second", version: 5 },
                    ])
                    const oracle = (dataSource.driver as OracleDriver).oracle
                    const query = repository
                        .createQueryBuilder()
                        .update()
                        .set({ title: "after" })
                        .whereEntity(testCase.select(first, second))
                        .returning('"version" INTO :version')
                        .setParameter("version", {
                            type: oracle.NUMBER,
                            dir: oracle.BIND_OUT,
                        })

                    if (testCase.redirect) query.where({ id: second.id })
                    const result = await query.execute()

                    // raw keeps the driver's native output binds
                    expect(result.raw).to.have.length(1)
                    expect(result.raw[0]).to.have.members(testCase.raw)

                    // entities are refreshed from the database, matched by id
                    expect(result.generatedMaps).to.have.length(
                        testCase.generatedMaps,
                    )
                    expect([first.version, second.version]).to.deep.equal(
                        testCase.versions,
                    )
                    if (!testCase.redirect) {
                        for (const entity of [first, second]) {
                            const reloaded = await repository.findOneByOrFail({
                                id: entity.id,
                            })
                            expect(entity.version).to.equal(reloaded.version)
                            expect(entity.updateDate).to.deep.equal(
                                reloaded.updateDate,
                            )
                        }
                    }
                }),
            ))
    }

    it("preserves custom output binds and does not reload the entity if updateEntity is set to false", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const post = await repository.save({ title: "first" })
                const originalDate = post.updateDate
                const oracle = (dataSource.driver as OracleDriver).oracle

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "after" })
                    .whereEntity(post)
                    .updateEntity(false)
                    .returning('"version" INTO :version')
                    .setParameter("version", {
                        type: oracle.NUMBER,
                        dir: oracle.BIND_OUT,
                    })
                    .execute()

                expect(result.raw).to.deep.equal([[2]])
                expect(result.generatedMaps).to.deep.equal([])
                expect(post.version).to.equal(1)
                expect(post.updateDate).to.deep.equal(originalDate)
            }),
        ))

    for (const restore of [false, true]) {
        it(`preserves custom output binds and reloads the entity on ${restore ? "restore" : "soft delete"}`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const repository = dataSource.getRepository(User)
                    const user = await repository.save({
                        name: "Alex",
                        likesCount: 0,
                    })
                    const oracle = (dataSource.driver as OracleDriver).oracle

                    if (restore) {
                        await repository
                            .createQueryBuilder()
                            .softDelete()
                            .whereEntity(user)
                            .execute()
                        expect(user.deletedAt).to.be.instanceOf(Date)
                    }

                    const queryBuilder = repository.createQueryBuilder()
                    const result = await (
                        restore
                            ? queryBuilder.restore()
                            : queryBuilder.softDelete()
                    )
                        .whereEntity(user)
                        .returning('"id" INTO :id')
                        .setParameter("id", {
                            type: oracle.NUMBER,
                            dir: oracle.BIND_OUT,
                        })
                        .execute()

                    // raw keeps the driver's native output binds
                    expect(result.raw).to.deep.equal([[user.id]])

                    // the entity is refreshed from the database
                    expect(result.generatedMaps).to.have.length(1)
                    const reloaded = await repository.findOneOrFail({
                        where: { id: user.id },
                        withDeleted: true,
                    })
                    if (restore) expect(reloaded.deletedAt).to.equal(null)
                    else expect(reloaded.deletedAt).to.be.instanceOf(Date)
                    expect(user.deletedAt).to.deep.equal(reloaded.deletedAt)
                }),
            ))
    }

    // Regression tests for #13081.
    for (const reversed of [false, true]) {
        it(`refreshes each entity with its own generated values on batch update (${reversed ? "reversed" : "forward"} order)`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const repository = dataSource.getRepository(Post)
                    const [first, second] = await repository.save([
                        { title: "first", version: 1 },
                        { title: "second", version: 5 },
                    ])
                    const input = reversed ? [second, first] : [first, second]

                    const result = await repository
                        .createQueryBuilder()
                        .update()
                        .set({ title: "after" })
                        .whereEntity(input)
                        .execute()

                    expect(result.raw).to.be.an("array").with.length(2)
                    expect(result.generatedMaps).to.have.length(2)

                    for (const row of result.raw) {
                        expect(row).to.not.have.property("id")
                        expect(row).to.have.all.keys("updateDate", "version")
                    }

                    const reloadedFirst = await repository.findOneByOrFail({
                        id: first.id,
                    })
                    const reloadedSecond = await repository.findOneByOrFail({
                        id: second.id,
                    })

                    expect(first.version).to.equal(2)
                    expect(second.version).to.equal(6)
                    expect(first.updateDate).to.deep.equal(
                        reloadedFirst.updateDate,
                    )
                    expect(second.updateDate).to.deep.equal(
                        reloadedSecond.updateDate,
                    )
                    expect(
                        result.generatedMaps.map((map) => map.version),
                    ).to.deep.equal(reversed ? [6, 2] : [2, 6])
                }),
            ))
    }

    it("preserves explicit structured returning columns alongside generated columns", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const [first, second] = await repository.save([
                    { title: "first", version: 1 },
                    { title: "second", version: 5 },
                ])
                first.title = "stale-first"
                second.title = "stale-second"

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "after" })
                    .whereEntity([second, first])
                    .returning(["title", "version"])
                    .execute()

                expect(result.raw).to.be.an("array").with.length(2)
                for (const row of result.raw) {
                    expect(row).to.have.all.keys(
                        "title",
                        "version",
                        "updateDate",
                    )
                    expect(row).to.not.have.property("id")
                    expect(row.title).to.equal("after")
                }

                expect(first.title).to.equal("after")
                expect(second.title).to.equal("after")
                expect(first.version).to.equal(2)
                expect(second.version).to.equal(6)
                expect(
                    result.generatedMaps.map((map) => map.version),
                ).to.deep.equal([6, 2])
            }),
        ))

    it("handles explicit returning columns that do not overlap generated columns, duplicate names, and explicit primary keys", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const [first, second] = await repository.save([
                    { title: "first", version: 1 },
                    { title: "second", version: 5 },
                ])

                // Disjoint column + duplicate entry in returning list
                const disjointResult = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "disjoint" })
                    .whereEntity([second, first])
                    .returning(["title", "title"])
                    .execute()

                expect(disjointResult.raw).to.have.length(2)
                for (const row of disjointResult.raw) {
                    expect(row).to.have.all.keys(
                        "title",
                        "updateDate",
                        "version",
                    )
                    expect(row).to.not.have.property("id")
                    expect(row.title).to.equal("disjoint")
                }
                expect([first.version, second.version]).to.deep.equal([2, 6])

                // Explicitly requested primary key stays in raw and generatedMaps
                const withPkResult = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "with-pk" })
                    .whereEntity([second, first])
                    .returning(["id", "title"])
                    .execute()

                expect(withPkResult.raw).to.have.length(2)
                for (const row of withPkResult.raw) {
                    expect(row).to.have.all.keys(
                        "id",
                        "title",
                        "updateDate",
                        "version",
                    )
                    expect(row.title).to.equal("with-pk")
                }
                expect([first.version, second.version]).to.deep.equal([3, 7])
                expect(
                    withPkResult.generatedMaps.map((map) => map.id),
                ).to.deep.equal([second.id, first.id])
            }),
        ))

    it("maps structured returning columns using database names and refreshes entity property names", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(NamedColumnPost)
                const [first, second] = await repository.save([
                    { title: "first", version: 2 },
                    { title: "second", version: 8 },
                ])
                first.title = "stale-first"
                second.title = "stale-second"

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "renamed" })
                    .whereEntity([second, first])
                    .returning(["title", "version"])
                    .execute()

                expect(result.raw).to.have.length(2)
                for (const row of result.raw) {
                    expect(row).to.have.all.keys(
                        "post_title",
                        "item_version",
                        "updated_at",
                    )
                    expect(row).to.not.have.property("item_id")
                }

                expect(first.title).to.equal("renamed")
                expect(second.title).to.equal("renamed")
                expect(first.version).to.equal(3)
                expect(second.version).to.equal(9)
                expect(first.updatedAt).to.be.instanceOf(Date)
                expect(second.updatedAt).to.be.instanceOf(Date)
            }),
        ))

    it("handles structured returning when the entity has no generated update columns", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(PlainNote)
                const [first, second] = await repository.save([
                    { title: "first", note: "one" },
                    { title: "second", note: "two" },
                ])
                first.title = "stale-first"
                second.title = "stale-second"
                first.note = "stale-one"
                second.note = "stale-two"

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "updated" })
                    .whereEntity([second, first])
                    .returning(["title", "note"])
                    .execute()

                expect(result.raw).to.have.length(2)
                for (const row of result.raw) {
                    expect(row).to.have.all.keys("title", "note")
                }
                expect(first.title).to.equal("updated")
                expect(first.note).to.equal("one")
                expect(second.title).to.equal("updated")
                expect(second.note).to.equal("two")
            }),
        ))

    it("leaves missing or filtered-out entities unchanged without shifting values", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const [first, second] = await repository.save([
                    { title: "keep", version: 1 },
                    { title: "target", version: 5 },
                ])
                const missing = Object.assign(new Post(), {
                    id: 999999,
                    title: "missing",
                    version: 42,
                    updateDate: new Date("2020-01-01T00:00:00.000Z"),
                })
                const originalMissingDate = missing.updateDate
                const originalFirstDate = first.updateDate

                // Missing row appears before existing row
                const batchResult = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "updated-second" })
                    .whereEntity([missing, second])
                    .returning(["title", "version"])
                    .execute()

                expect(batchResult.raw).to.have.length(1)
                expect(batchResult.generatedMaps).to.have.length(1)
                expect(missing.title).to.equal("missing")
                expect(missing.version).to.equal(42)
                expect(missing.updateDate).to.deep.equal(originalMissingDate)
                expect(second.title).to.equal("updated-second")
                expect(second.version).to.equal(6)

                // Restrict the update to second while both entities stay in whereEntity
                const filteredResult = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "filtered-update" })
                    .whereEntity([first, second])
                    .whereInIds([first.id, second.id])
                    .andWhere("title = :title", { title: "updated-second" })
                    .returning(["title", "version"])
                    .execute()

                expect(filteredResult.raw).to.have.length(1)
                expect(filteredResult.generatedMaps).to.have.length(1)
                expect(first.title).to.equal("keep")
                expect(first.version).to.equal(1)
                expect(first.updateDate).to.deep.equal(originalFirstDate)
                expect(second.title).to.equal("filtered-update")
                expect(second.version).to.equal(7)
            }),
        ))

    it("leaves the supplied entity unchanged when a structured returning update redirects its where clause", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const [first, second] = await repository.save([
                    { title: "first", version: 1 },
                    { title: "second", version: 5 },
                ])
                const originalFirstDate = first.updateDate

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "after" })
                    .whereEntity(first)
                    .where({ id: second.id })
                    .returning(["title", "version"])
                    .execute()

                expect(result.raw).to.have.length(1)
                expect(result.raw[0].title).to.equal("after")
                expect(result.raw[0].version).to.equal(6)
                expect(result.generatedMaps).to.deep.equal([])
                expect(first.title).to.equal("first")
                expect(first.version).to.equal(1)
                expect(first.updateDate).to.deep.equal(originalFirstDate)
            }),
        ))

    it("handles zero-row structured returning updates without throwing or mutating", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const missing = Object.assign(new Post(), {
                    id: 999999,
                    title: "missing",
                    version: 7,
                    updateDate: new Date("2020-01-01T00:00:00.000Z"),
                })
                const originalDate = missing.updateDate

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "after" })
                    .whereEntity([missing])
                    .returning(["title", "version"])
                    .execute()

                expect(result.raw).to.deep.equal([])
                expect(result.generatedMaps).to.deep.equal([])
                expect(missing.title).to.equal("missing")
                expect(missing.version).to.equal(7)
                expect(missing.updateDate).to.deep.equal(originalDate)

                const implicitResult = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "after" })
                    .whereEntity([missing])
                    .execute()

                expect(implicitResult.raw).to.deep.equal([])
                expect(implicitResult.generatedMaps).to.deep.equal([])
                expect(missing.version).to.equal(7)
            }),
        ))

    it("does not rewrite structured returning results when updateEntity is set to false", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const post = await repository.save({
                    title: "first",
                    version: 1,
                })
                const originalDate = post.updateDate

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "after" })
                    .whereEntity(post)
                    .updateEntity(false)
                    .returning(["title", "version"])
                    .execute()

                expect(result.raw).to.deep.equal([["after"], [2]])
                expect(result.generatedMaps).to.deep.equal([])
                expect(post.title).to.equal("first")
                expect(post.version).to.equal(1)
                expect(post.updateDate).to.deep.equal(originalDate)
            }),
        ))

    it("refreshes batch softDelete and restore with structured returning and partial matches", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(
                    VersionedSoftDeleteUser,
                )
                const [first, second] = await repository.save([
                    { name: "Alice", version: 1 },
                    { name: "Bob", version: 4 },
                ])

                // Soft delete only first initially
                const singleDelete = await repository
                    .createQueryBuilder()
                    .softDelete()
                    .whereEntity(first)
                    .returning(["name", "deletedAt"])
                    .execute()

                expect(singleDelete.raw).to.have.length(1)
                expect(singleDelete.raw[0]).to.have.all.keys(
                    "name",
                    "deletedAt",
                    "updatedAt",
                    "version",
                )
                expect(first.deletedAt).to.be.instanceOf(Date)
                expect(first.version).to.equal(2)
                const firstDeletedAt = first.deletedAt

                // Batch soft delete [second, first] — first is already deleted so only second updates
                const batchDelete = await repository
                    .createQueryBuilder()
                    .softDelete()
                    .whereEntity([second, first])
                    .returning(["name", "deletedAt"])
                    .execute()

                expect(batchDelete.raw).to.have.length(1)
                expect(batchDelete.generatedMaps).to.have.length(1)
                expect(first.deletedAt).to.deep.equal(firstDeletedAt)
                expect(first.version).to.equal(2)
                expect(second.deletedAt).to.be.instanceOf(Date)
                expect(second.version).to.equal(5)

                // Batch restore [second, first]
                const batchRestore = await repository
                    .createQueryBuilder()
                    .restore()
                    .whereEntity([second, first])
                    .returning(["name", "deletedAt"])
                    .execute()

                expect(batchRestore.raw).to.have.length(2)
                expect(batchRestore.generatedMaps).to.have.length(2)
                expect(first.deletedAt).to.equal(null)
                expect(second.deletedAt).to.equal(null)
                expect(first.version).to.equal(3)
                expect(second.version).to.equal(6)
                expect(
                    batchRestore.generatedMaps.map((map) => map.version),
                ).to.deep.equal([6, 3])
            }),
        ))

    it("matches composite primary key rows regardless of input order or missing entities", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(CompositeKeyItem)
                const [first, second] = await repository.save([
                    { tenantId: 1, itemCode: "A", title: "first", version: 1 },
                    { tenantId: 2, itemCode: "B", title: "second", version: 5 },
                ])
                const missing = Object.assign(new CompositeKeyItem(), {
                    tenantId: 9,
                    itemCode: "MISSING",
                    title: "missing",
                    version: 99,
                })

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "updated" })
                    .whereEntity([missing, second, first])
                    .returning(["title", "version"])
                    .execute()

                expect(result.raw).to.have.length(2)
                for (const row of result.raw) {
                    expect(row).to.have.all.keys(
                        "item_title",
                        "item_version",
                        "updated_at",
                    )
                    expect(row).to.not.have.property("tenant_id")
                    expect(row).to.not.have.property("item_code")
                }

                expect(missing.title).to.equal("missing")
                expect(missing.version).to.equal(99)
                expect(second.title).to.equal("updated")
                expect(second.version).to.equal(6)
                expect(first.title).to.equal("updated")
                expect(first.version).to.equal(2)
                expect(
                    result.generatedMaps.map((map) => map.version),
                ).to.deep.equal([6, 2])
            }),
        ))

    it("matches primary keys with value transformers", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(TransformedPkItem)
                const [first, second] = await repository.save([
                    { id: "key:one", title: "first", version: 1 },
                    { id: "key:two", title: "second", version: 4 },
                ])

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ title: "after" })
                    .whereEntity([second, first])
                    .returning(["title", "version"])
                    .execute()

                expect(result.raw).to.have.length(2)
                for (const row of result.raw) {
                    expect(row).to.have.all.keys("title", "version")
                    expect(row).to.not.have.property("id")
                }
                expect(first.version).to.equal(2)
                expect(second.version).to.equal(5)
                expect(first.title).to.equal("after")
                expect(second.title).to.equal("after")
                expect(
                    result.generatedMaps.map((map) => map.version),
                ).to.deep.equal([5, 2])
            }),
        ))

    it("refreshes a single entity when updating its primary key with a literal value", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const [first, second] = await repository.save([
                    { title: "first", version: 1 },
                    { title: "second", version: 5 },
                ])
                const newFirstId = first.id + 1000
                const newSecondId = second.id + 2000

                const implicitResult = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ id: newFirstId, title: "after-implicit" })
                    .whereEntity(first)
                    .execute()

                expect(implicitResult.raw).to.have.length(1)
                expect(implicitResult.raw[0]).to.have.all.keys(
                    "updateDate",
                    "version",
                )
                expect(implicitResult.raw[0]).to.not.have.property("id")
                expect(implicitResult.generatedMaps).to.have.length(1)
                expect(first.version).to.equal(2)
                const reloadedFirst = await repository.findOneByOrFail({
                    id: newFirstId,
                })
                expect(reloadedFirst.title).to.equal("after-implicit")
                expect(reloadedFirst.version).to.equal(2)
                expect(first.updateDate).to.deep.equal(reloadedFirst.updateDate)

                const explicitResult = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ id: newSecondId, title: "after-explicit" })
                    .whereEntity(second)
                    .returning(["id", "version"])
                    .execute()

                expect(explicitResult.raw).to.have.length(1)
                expect(explicitResult.raw[0]).to.have.all.keys(
                    "id",
                    "version",
                    "updateDate",
                )
                expect(explicitResult.generatedMaps).to.have.length(1)
                expect(second.id).to.equal(newSecondId)
                expect(second.version).to.equal(6)
                const reloadedSecond = await repository.findOneByOrFail({
                    id: newSecondId,
                })
                expect(reloadedSecond.title).to.equal("after-explicit")
                expect(second.updateDate).to.deep.equal(
                    reloadedSecond.updateDate,
                )
            }),
        ))

    it("matches composite primary key rows when updating a shared primary key column", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(CompositeKeyItem)
                const [first, second] = await repository.save([
                    { tenantId: 1, itemCode: "A", title: "first", version: 1 },
                    { tenantId: 2, itemCode: "B", title: "second", version: 5 },
                ])
                const missing = Object.assign(new CompositeKeyItem(), {
                    tenantId: 9,
                    itemCode: "MISSING",
                    title: "missing",
                    version: 99,
                })

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ tenantId: 20, title: "moved" })
                    .whereEntity([missing, second, first])
                    .returning(["title", "version"])
                    .execute()

                expect(result.raw).to.have.length(2)
                for (const row of result.raw) {
                    expect(row).to.have.all.keys(
                        "item_title",
                        "item_version",
                        "updated_at",
                    )
                    expect(row).to.not.have.property("tenant_id")
                    expect(row).to.not.have.property("item_code")
                }

                expect(missing.title).to.equal("missing")
                expect(missing.version).to.equal(99)
                expect(second.title).to.equal("moved")
                expect(second.version).to.equal(6)
                expect(first.title).to.equal("moved")
                expect(first.version).to.equal(2)
                expect(
                    result.generatedMaps.map((map) => map.version),
                ).to.deep.equal([6, 2])
            }),
        ))

    it("refreshes a single entity when updating its primary key with a SQL expression", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Post)
                const post = await repository.save({
                    title: "first",
                    version: 1,
                })
                const expectedId = post.id + 100

                const result = await repository
                    .createQueryBuilder()
                    .update()
                    .set({ id: () => '"id" + 100', title: "expr" })
                    .whereEntity(post)
                    .returning(["id", "version"])
                    .execute()

                expect(result.raw).to.have.length(1)
                expect(result.generatedMaps).to.have.length(1)
                expect(post.id).to.equal(expectedId)
                expect(post.version).to.equal(2)
                const reloaded = await repository.findOneByOrFail({
                    id: expectedId,
                })
                expect(reloaded.title).to.equal("expr")
                expect(post.updateDate).to.deep.equal(reloaded.updateDate)
            }),
        ))
})
