import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { BoolBigIntItem } from "./entity/BoolBigIntItem"
import { BufferKeyItem } from "./entity/BufferKeyItem"
import { CompositeItem } from "./entity/CompositeItem"
import { CompositeTag } from "./entity/CompositeTag"
import { DateKeyItem } from "./entity/DateKeyItem"
import { EmbeddedKey, EmbeddedKeyItem } from "./entity/EmbeddedKeyItem"
import { NonIdItem } from "./entity/NonIdItem"
import { NumberItem } from "./entity/NumberItem"
import { Parent } from "./entity/Parent"
import {
    CompositeRelationKeyItem,
    Owner,
    RelationKeyItem,
} from "./entity/RelationKeyItem"
import { StiAlphaItem, StiBetaItem } from "./entity/StiItem"
import { StringItem } from "./entity/StringItem"

describe("repository > relation-array matching", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
            enabledDrivers: ["better-sqlite3"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    describe("scalar primary keys", () => {
        it("should match and merge string primary keys including duplicate incoming items", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existing = new StringItem()
                existing.id = "a"
                existing.name = "Existing A"
                existing.extra = "keep"

                const parent = new Parent()
                parent.title = "Parent"
                parent.stringItems = [existing]

                const merged = repo.merge(parent, {
                    stringItems: [
                        { id: "a", name: "Updated A" },
                        { id: "b", name: "First B" },
                        { id: "b", name: "Updated B", extra: "from-second" },
                    ],
                })

                expect(merged.stringItems).to.have.lengthOf(2)
                expect(merged.stringItems[0]).to.equal(existing)
                expect(merged.stringItems[0].name).to.equal("Updated A")
                expect(merged.stringItems[0].extra).to.equal("keep")
                expect(merged.stringItems[1].id).to.equal("b")
                expect(merged.stringItems[1].name).to.equal("Updated B")
                expect(merged.stringItems[1].extra).to.equal("from-second")
            })
        })

        it("should match and merge numeric primary keys including duplicate incoming items in create()", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const created = repo.create({
                    title: "Created",
                    numberItems: [
                        { id: 1, name: "First" },
                        { id: 2, name: "Second" },
                        { id: 1, name: "Updated First", extra: "merged" },
                    ],
                })

                expect(created.numberItems).to.have.lengthOf(2)
                expect(created.numberItems[0].id).to.equal(1)
                expect(created.numberItems[0].name).to.equal("Updated First")
                expect(created.numberItems[0].extra).to.equal("merged")
                expect(created.numberItems[1].id).to.equal(2)
            })
        })

        it("should treat string and number IDs as distinct (type-sensitive)", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existing = new NumberItem()
                existing.id = 1
                existing.name = "Numeric 1"

                const parent = new Parent()
                parent.title = "Parent"
                parent.numberItems = [existing]

                const merged = repo.merge(parent, {
                    numberItems: [{ id: "1" as any, name: "String 1" }],
                })

                expect(merged.numberItems).to.have.lengthOf(2)
                expect(merged.numberItems[0].name).to.equal("Numeric 1")
                expect(merged.numberItems[1].name).to.equal("String 1")
            })
        })
    })

    describe("composite primary keys", () => {
        it("should match composite keys and distinguish keys sharing a component", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const item1A = new CompositeItem()
                item1A.tenantId = 1
                item1A.code = "A"
                item1A.name = "Existing 1-A"
                item1A.extra = "preserved"

                const item2A = new CompositeItem()
                item2A.tenantId = 2
                item2A.code = "A"
                item2A.name = "Existing 2-A"

                const parent = new Parent()
                parent.title = "Parent"
                parent.compositeItems = [item1A, item2A]

                const merged = repo.merge(parent, {
                    compositeItems: [
                        { tenantId: 1, code: "A", name: "Updated 1-A" },
                        { tenantId: 1, code: "B", name: "New 1-B" },
                        {
                            tenantId: 1,
                            code: "B",
                            name: "Updated 1-B",
                            extra: "second",
                        },
                        { tenantId: 2, code: "A", name: "Updated 2-A" },
                    ],
                })

                expect(merged.compositeItems).to.have.lengthOf(3)
                expect(merged.compositeItems[0]).to.equal(item1A)
                expect(merged.compositeItems[0].name).to.equal("Updated 1-A")
                expect(merged.compositeItems[0].extra).to.equal("preserved")

                expect(merged.compositeItems[1]).to.equal(item2A)
                expect(merged.compositeItems[1].name).to.equal("Updated 2-A")

                expect(merged.compositeItems[2].tenantId).to.equal(1)
                expect(merged.compositeItems[2].code).to.equal("B")
                expect(merged.compositeItems[2].name).to.equal("Updated 1-B")
                expect(merged.compositeItems[2].extra).to.equal("second")
            })
        })

        it("should match embedded composite primary keys", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existing = new EmbeddedKeyItem()
                existing.key = new EmbeddedKey()
                existing.key.partA = 10
                existing.key.partB = "X"
                existing.label = "Initial"
                existing.extra = "keep"

                const parent = new Parent()
                parent.title = "Parent"
                parent.embeddedKeyItems = [existing]

                const merged = repo.merge(parent, {
                    embeddedKeyItems: [
                        {
                            key: { partA: 10, partB: "X" },
                            label: "Updated",
                        },
                        {
                            key: { partA: 10, partB: "Y" },
                            label: "First Y",
                        },
                        {
                            key: { partA: 10, partB: "Y" },
                            label: "Updated Y",
                        },
                    ],
                })

                expect(merged.embeddedKeyItems).to.have.lengthOf(2)
                expect(merged.embeddedKeyItems[0]).to.equal(existing)
                expect(merged.embeddedKeyItems[0].label).to.equal("Updated")
                expect(merged.embeddedKeyItems[0].extra).to.equal("keep")
                expect(merged.embeddedKeyItems[1].key.partB).to.equal("Y")
                expect(merged.embeddedKeyItems[1].label).to.equal("Updated Y")
            })
        })

        it("should match many-to-many relations with composite primary keys", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const tag = new CompositeTag()
                tag.namespace = "core"
                tag.slug = "orm"
                tag.label = "ORM"

                const parent = new Parent()
                parent.title = "Parent"
                parent.compositeTags = [tag]

                const merged = repo.merge(parent, {
                    compositeTags: [
                        { namespace: "core", slug: "orm", label: "TypeORM" },
                        { namespace: "db", slug: "sqlite", label: "SQLite" },
                        {
                            namespace: "db",
                            slug: "sqlite",
                            label: "Better SQLite",
                        },
                    ],
                })

                expect(merged.compositeTags).to.have.lengthOf(2)
                expect(merged.compositeTags[0]).to.equal(tag)
                expect(merged.compositeTags[0].label).to.equal("TypeORM")
                expect(merged.compositeTags[1].slug).to.equal("sqlite")
                expect(merged.compositeTags[1].label).to.equal("Better SQLite")
            })
        })
    })

    describe("fallback and duplicate semantics", () => {
        it("should never match entities with missing or incomplete primary keys", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existingIncomplete = new CompositeItem()
                existingIncomplete.tenantId = 1
                existingIncomplete.name = "No Code"

                const parent = new Parent()
                parent.title = "Parent"
                parent.compositeItems = [existingIncomplete]

                const merged = repo.merge(parent, {
                    compositeItems: [
                        { tenantId: 1, name: "Incoming 1" },
                        { tenantId: 1, name: "Incoming 2" },
                    ],
                })

                expect(merged.compositeItems).to.have.lengthOf(3)
            })
        })

        it("should preserve first-match behaviour when existing array has duplicate IDs", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const first = new CompositeItem()
                first.tenantId = 1
                first.code = "DUP"
                first.name = "First"

                const second = new CompositeItem()
                second.tenantId = 1
                second.code = "DUP"
                second.name = "Second"

                const parent = new Parent()
                parent.title = "Parent"
                parent.compositeItems = [first, second]

                const merged = repo.merge(parent, {
                    compositeItems: [
                        { tenantId: 1, code: "DUP", name: "Merged" },
                    ],
                })

                expect(merged.compositeItems).to.have.lengthOf(2)
                expect(merged.compositeItems[0].name).to.equal("Merged")
                expect(merged.compositeItems[1].name).to.equal("Second")
            })
        })

        it("should fall back to compareEntities() for Date primary-key components", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existing = new DateKeyItem()
                existing.createdAt = new Date("2026-01-01T00:00:00.000Z")
                existing.code = "A"
                existing.name = "Original"

                const parent = new Parent()
                parent.title = "Parent"
                parent.dateKeyItems = [existing]

                const merged = repo.merge(parent, {
                    dateKeyItems: [
                        {
                            createdAt: new Date("2026-01-01T00:00:00.000Z"),
                            code: "A",
                            name: "Updated",
                        },
                        {
                            createdAt: new Date("2026-01-02T00:00:00.000Z"),
                            code: "A",
                            name: "Second",
                        },
                    ],
                })

                expect(merged.dateKeyItems).to.have.lengthOf(2)
                expect(merged.dateKeyItems[0]).to.equal(existing)
                expect(merged.dateKeyItems[0].name).to.equal("Updated")
                expect(merged.dateKeyItems[1].name).to.equal("Second")
            })
        })

        it("should fall back to compareEntities() for Buffer primary-key components", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existing = new BufferKeyItem()
                existing.keyBytes = Buffer.from([1, 2, 3])
                existing.code = "B"
                existing.name = "Original"

                const parent = new Parent()
                parent.title = "Parent"
                parent.bufferKeyItems = [existing]

                const merged = repo.merge(parent, {
                    bufferKeyItems: [
                        {
                            keyBytes: Buffer.from([1, 2, 3]),
                            code: "B",
                            name: "Updated",
                        },
                        {
                            keyBytes: Buffer.from([4, 5, 6]),
                            code: "B",
                            name: "Second",
                        },
                    ],
                })

                expect(merged.bufferKeyItems).to.have.lengthOf(2)
                expect(merged.bufferKeyItems[0]).to.equal(existing)
                expect(merged.bufferKeyItems[0].name).to.equal("Updated")
                expect(merged.bufferKeyItems[1].name).to.equal("Second")
            })
        })

        it("should not match single-column id when value is NaN (matching compareIds)", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existing = new NumberItem()
                existing.id = NaN
                existing.name = "Existing NaN"

                const parent = new Parent()
                parent.title = "Parent"
                parent.numberItems = [existing]

                const merged = repo.merge(parent, {
                    numberItems: [{ id: NaN, name: "Incoming NaN" }],
                })

                expect(merged.numberItems).to.have.lengthOf(2)

                const created = repo.create({
                    title: "Created",
                    numberItems: [
                        { id: NaN, name: "First NaN" },
                        { id: NaN, name: "Second NaN" },
                    ],
                })

                expect(created.numberItems).to.have.lengthOf(2)
            })
        })

        it("should match single-column non-id primary keys in create() and merge()", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const created = repo.create({
                    title: "Created",
                    nonIdItems: [
                        { code: "K1", name: "First" },
                        { code: "K1", name: "Updated", extra: "from-second" },
                    ],
                })
                expect(created.nonIdItems).to.have.lengthOf(1)
                expect(created.nonIdItems[0].name).to.equal("Updated")
                expect(created.nonIdItems[0].extra).to.equal("from-second")

                const existing = new NonIdItem()
                existing.code = "K1"
                existing.name = "Existing"
                existing.extra = "keep"

                const parent = new Parent()
                parent.title = "Parent"
                parent.nonIdItems = [existing]

                const merged = repo.merge(parent, {
                    nonIdItems: [
                        { code: "K1", name: "Merged" },
                        { code: "K2", name: "Added" },
                    ],
                })
                expect(merged.nonIdItems).to.have.lengthOf(2)
                expect(merged.nonIdItems[0]).to.equal(existing)
                expect(merged.nonIdItems[0].name).to.equal("Merged")
                expect(merged.nonIdItems[0].extra).to.equal("keep")
            })
        })

        it("should match boolean and bigint composite primary key components in create() and merge()", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const created = repo.create({
                    title: "Created",
                    boolBigIntItems: [
                        { active: true, seq: 10n, name: "First" },
                        { active: false, seq: 10n, name: "False 10" },
                        {
                            active: true,
                            seq: 10n,
                            name: "Updated True 10",
                            extra: "merged",
                        },
                    ],
                })
                expect(created.boolBigIntItems).to.have.lengthOf(2)
                expect(created.boolBigIntItems[0].name).to.equal(
                    "Updated True 10",
                )
                expect(created.boolBigIntItems[0].extra).to.equal("merged")

                const existing = new BoolBigIntItem()
                existing.active = true
                existing.seq = 10n
                existing.name = "Existing"

                const parent = new Parent()
                parent.title = "Parent"
                parent.boolBigIntItems = [existing]

                const merged = repo.merge(parent, {
                    boolBigIntItems: [
                        { active: true, seq: 10n, name: "Merged" },
                        { active: true, seq: 20n, name: "New 20" },
                    ],
                })
                expect(merged.boolBigIntItems).to.have.lengthOf(2)
                expect(merged.boolBigIntItems[0]).to.equal(existing)
                expect(merged.boolBigIntItems[0].name).to.equal("Merged")
            })
        })

        it("should handle @ManyToOne relation-based primary keys via compareEntities() fallback", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const owner1 = new Owner()
                owner1.id = 1
                owner1.name = "Owner 1"

                const existing = new RelationKeyItem()
                existing.owner = owner1
                existing.ownerId = 1
                existing.name = "Existing"

                const parent = new Parent()
                parent.title = "Parent"
                parent.relationKeyItems = [existing]

                const merged = repo.merge(parent, {
                    relationKeyItems: [
                        { ownerId: 1, name: "Updated" },
                        { ownerId: 2, name: "Second" },
                    ],
                })
                expect(merged.relationKeyItems).to.have.lengthOf(2)
                expect(merged.relationKeyItems[0]).to.equal(existing)
                expect(merged.relationKeyItems[0].name).to.equal("Updated")

                const created = repo.create({
                    title: "Created",
                    relationKeyItems: [
                        { ownerId: 1, name: "First" },
                        { ownerId: 1, name: "Merged" },
                    ],
                })
                expect(created.relationKeyItems).to.have.lengthOf(1)
                expect(created.relationKeyItems[0].name).to.equal("Merged")
            })
        })

        it("should handle composite relation-based primary keys via compareEntities() fallback", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existing = new CompositeRelationKeyItem()
                existing.ownerId = 1
                existing.slot = "primary"
                existing.name = "Existing"

                const parent = new Parent()
                parent.title = "Parent"
                parent.compositeRelationKeyItems = [existing]

                const merged = repo.merge(parent, {
                    compositeRelationKeyItems: [
                        { ownerId: 1, slot: "primary", name: "Updated" },
                        { ownerId: 1, slot: "secondary", name: "Added" },
                    ],
                })
                expect(merged.compositeRelationKeyItems).to.have.lengthOf(2)
                expect(merged.compositeRelationKeyItems[0]).to.equal(existing)
                expect(merged.compositeRelationKeyItems[0].name).to.equal(
                    "Updated",
                )

                const created = repo.create({
                    title: "Created",
                    compositeRelationKeyItems: [
                        { ownerId: 1, slot: "primary", name: "First" },
                        { ownerId: 1, slot: "primary", name: "Merged" },
                    ],
                })
                expect(created.compositeRelationKeyItems).to.have.lengthOf(1)
                expect(created.compositeRelationKeyItems[0].name).to.equal(
                    "Merged",
                )
            })
        })

        it("should preserve STI subclass instantiation and matching in relation arrays", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existingAlpha = new StiAlphaItem()
                existingAlpha.id = 1
                existingAlpha.commonName = "Alpha"
                existingAlpha.alphaProp = "A1"

                const parent = new Parent()
                parent.title = "Parent"
                parent.stiItems = [existingAlpha]

                const merged = repo.merge(parent, {
                    stiItems: [
                        {
                            id: 1,
                            type: "alpha",
                            commonName: "Alpha Updated",
                            alphaProp: "A2",
                        } as any,
                        {
                            id: 2,
                            type: "beta",
                            commonName: "Beta",
                            betaProp: "B1",
                        } as any,
                    ],
                })

                expect(merged.stiItems).to.have.lengthOf(2)
                expect(merged.stiItems[0]).to.equal(existingAlpha)
                expect(merged.stiItems[0]).to.be.instanceOf(StiAlphaItem)
                expect((merged.stiItems[0] as StiAlphaItem).alphaProp).to.equal(
                    "A2",
                )
                expect(merged.stiItems[1]).to.be.instanceOf(StiBetaItem)
                expect((merged.stiItems[1] as StiBetaItem).betaProp).to.equal(
                    "B1",
                )

                const created = repo.create({
                    title: "Created",
                    stiItems: [
                        {
                            id: 10,
                            type: "alpha",
                            commonName: "First",
                            alphaProp: "X",
                        } as any,
                        {
                            id: 10,
                            type: "alpha",
                            commonName: "Second",
                            alphaProp: "Y",
                        } as any,
                    ],
                })
                expect(created.stiItems).to.have.lengthOf(1)
                expect(created.stiItems[0]).to.be.instanceOf(StiAlphaItem)
                expect(
                    (created.stiItems[0] as StiAlphaItem).alphaProp,
                ).to.equal("Y")
            })
        })

        it("should handle empty incoming relation array without scanning existing items", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                const existing = new CompositeItem()
                existing.tenantId = 1
                existing.code = "A"
                existing.name = "Existing"

                const parent = new Parent()
                parent.title = "Parent"
                parent.compositeItems = [existing]

                const merged = repo.merge(parent, {
                    compositeItems: [],
                })
                expect(merged.compositeItems).to.have.lengthOf(1)
                expect(merged.compositeItems[0]).to.equal(existing)

                const created = repo.create({
                    title: "Created",
                    compositeItems: [],
                })
                expect(created.compositeItems).to.deep.equal([])
            })
        })

        it("should match Map-subclass entities with composite primary keys", () => {
            dataSources.forEach((dataSource) => {
                const repo = dataSource.getRepository(Parent)

                class MapCompositeItem extends Map {
                    tenantId!: number
                    code!: string
                    name!: string
                }

                const existing = new MapCompositeItem()
                existing.tenantId = 1
                existing.code = "MAP"
                existing.name = "Initial"

                const parent = new Parent()
                parent.title = "Parent"
                parent.compositeItems = [existing as unknown as CompositeItem]

                const merged = repo.merge(parent, {
                    compositeItems: [
                        { tenantId: 1, code: "MAP", name: "Updated" },
                    ],
                })

                expect(merged.compositeItems).to.have.lengthOf(1)
                expect(merged.compositeItems[0]).to.equal(existing)
                expect(merged.compositeItems[0].name).to.equal("Updated")
            })
        })
    })
})
