import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import "../../../utils/test-setup"
import {
    closeTestingConnections,
    createTestingConnections,
} from "../../../utils/test-utils"
import { Container } from "./entity/Container"

type Relation = Exclude<keyof Container, "id">

describe("repository > create and merge > to-many relations", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
            // create() and merge() never reach the database
            enabledDrivers: ["better-sqlite3"],
        })
    })
    after(() => closeTestingConnections(dataSources))

    const create = (
        dataSource: DataSource,
        relation: Relation,
        items: object[],
    ): any[] =>
        dataSource.getRepository(Container).create({ [relation]: items })[
            relation
        ]

    // two different keys per shape; every call returns fresh, equal values
    const keyShapes: {
        title: string
        relation: Relation
        first: () => object
        second: () => object
    }[] = [
        {
            title: "number",
            relation: "numberItems",
            first: () => ({ id: 1 }),
            second: () => ({ id: 2 }),
        },
        {
            title: "string",
            relation: "stringItems",
            first: () => ({ id: "a" }),
            second: () => ({ id: "b" }),
        },
        {
            title: "bigint",
            relation: "bigintItems",
            // not distinguishable once converted to a number
            first: () => ({ id: 9007199254740992n }),
            second: () => ({ id: 9007199254740993n }),
        },
        {
            title: "Uint8Array",
            relation: "binaryItems",
            first: () => ({ id: Uint8Array.of(1, 2) }),
            second: () => ({ id: Uint8Array.of(1, 3) }),
        },
        {
            title: "composite",
            relation: "compositeItems",
            first: () => ({ tenantId: 1, code: "a" }),
            second: () => ({ tenantId: 1, code: "b" }),
        },
        {
            title: "composite with a null column",
            relation: "compositeItems",
            first: () => ({ tenantId: 1, code: null }),
            second: () => ({ tenantId: 2, code: null }),
        },
        {
            title: "composite with a relation column",
            relation: "linkItems",
            first: () => ({ item: { id: 1 }, position: 1 }),
            second: () => ({ item: { id: 2 }, position: 1 }),
        },
    ]

    keyShapes.forEach(({ title, relation, first, second }) => {
        describe(`${title} primary key`, () => {
            it("should create a single entity from items with the same key", () =>
                dataSources.forEach((dataSource) => {
                    const items = create(dataSource, relation, [
                        { ...first(), name: "first" },
                        { ...second(), name: "second" },
                        { ...first(), name: "first again" },
                    ])

                    expect(items.map((item) => item.name)).to.eql([
                        "first again",
                        "second",
                    ])
                }))

            it("should merge into the items the entity already has", () =>
                dataSources.forEach((dataSource) => {
                    const repository = dataSource.getRepository(Container)
                    const container = repository.create({
                        [relation]: [{ ...first(), name: "first" }],
                    })
                    const existingItem = container[relation][0]

                    repository.merge(container, {
                        [relation]: [
                            { ...second(), name: "second" },
                            { ...first(), name: "first again" },
                        ],
                    })

                    const items: any[] = container[relation]
                    expect(items.map((item) => item.name)).to.eql([
                        "first again",
                        "second",
                    ])
                    expect(items[0]).to.equal(existingItem)
                }))
        })
    })

    it("should keep items without a primary key apart", () =>
        dataSources.forEach((dataSource) => {
            expect(
                create(dataSource, "numberItems", [
                    { name: "first" },
                    { name: "second" },
                ]),
            ).to.have.length(2)

            expect(
                create(dataSource, "compositeItems", [
                    { tenantId: 1, name: "first" },
                    { tenantId: 1, name: "second" },
                ]),
            ).to.have.length(2)
        }))

    it("should keep items apart when all their primary columns are null", () =>
        dataSources.forEach((dataSource) => {
            expect(
                create(dataSource, "numberItems", [{ id: null }, { id: null }]),
            ).to.have.length(2)

            expect(
                create(dataSource, "compositeItems", [
                    { tenantId: null, code: null },
                    { tenantId: null, code: null },
                ]),
            ).to.have.length(2)
        }))

    it("should match a Buffer key with a Uint8Array key of the same bytes", () =>
        dataSources.forEach((dataSource) => {
            expect(
                create(dataSource, "binaryItems", [
                    { id: Buffer.from([1, 2]) },
                    { id: Uint8Array.of(1, 2) },
                ]),
            ).to.have.length(1)
        }))

    it("should match NaN keys", () =>
        dataSources.forEach((dataSource) => {
            expect(
                create(dataSource, "numberItems", [{ id: NaN }, { id: NaN }]),
            ).to.have.length(1)

            expect(
                create(dataSource, "compositeItems", [
                    { tenantId: NaN, code: "a" },
                    { tenantId: NaN, code: "a" },
                    { tenantId: NaN, code: null },
                ]),
            ).to.have.length(2)
        }))

    it("should tell infinite keys apart by their sign", () =>
        dataSources.forEach((dataSource) => {
            expect(
                create(dataSource, "numberItems", [
                    { id: Infinity },
                    { id: -Infinity },
                    { id: Infinity },
                    { id: NaN },
                ]),
            ).to.have.length(3)

            expect(
                create(dataSource, "compositeItems", [
                    { tenantId: Infinity, code: "a" },
                    { tenantId: -Infinity, code: "a" },
                    { tenantId: Infinity, code: "a" },
                ]),
            ).to.have.length(2)
        }))

    it("should match positive and negative zero keys", () =>
        dataSources.forEach((dataSource) => {
            expect(
                create(dataSource, "numberItems", [{ id: 0 }, { id: -0 }]),
            ).to.have.length(1)

            expect(
                create(dataSource, "compositeItems", [
                    { tenantId: 0, code: "a" },
                    { tenantId: -0, code: "a" },
                ]),
            ).to.have.length(1)
        }))

    it("should not compare every item with every other item", () =>
        dataSources.forEach((dataSource) => {
            const metadata = dataSource
                .getMetadata(Container)
                .findRelationWithPropertyPath(
                    "numberItems",
                )!.inverseEntityMetadata
            const compareEntities = metadata.compareEntities.bind(metadata)
            let comparisons = 0
            metadata.compareEntities = (...args) => {
                comparisons++
                return compareEntities(...args)
            }

            try {
                const items = create(
                    dataSource,
                    "numberItems",
                    Array.from({ length: 2000 }, (_, index) => ({ id: index })),
                )

                expect(items).to.have.length(2000)
                expect(comparisons).to.equal(0)
            } finally {
                metadata.compareEntities = compareEntities
            }
        }))
})
