import { expect } from "chai"
import type { ObjectLiteral } from "../../../src/common/ObjectLiteral"
import type { ColumnMetadata } from "../../../src/metadata/ColumnMetadata"
import type { EntityMetadata } from "../../../src/metadata/EntityMetadata"
import type { QueryExpressionMap } from "../../../src/query-builder/QueryExpressionMap"
import {
    getOracleUpdateReturningColumns,
    ReturningResultsEntityUpdator,
} from "../../../src/query-builder/ReturningResultsEntityUpdator"
import { UpdateResult } from "../../../src/query-builder/result/UpdateResult"
import type { QueryRunner } from "../../../src/query-runner/QueryRunner"
import { OrmUtils } from "../../../src/util/OrmUtils"

function makeColumn(
    propertyPath: string,
    databaseName: string,
    isPrimary = false,
): ColumnMetadata {
    return {
        propertyPath,
        propertyName: propertyPath,
        databaseName,
        isPrimary,
        isUpdate: true,
        createValueMap: (value: unknown) => ({ [propertyPath]: value }),
        getEntityValue: (entity: ObjectLiteral) => entity[propertyPath],
        getEntityValueMap: (entity: ObjectLiteral) =>
            entity[propertyPath] === undefined || entity[propertyPath] === null
                ? undefined
                : { [propertyPath]: entity[propertyPath] },
    } as unknown as ColumnMetadata
}

function makeFixture(options: {
    columns: ColumnMetadata[]
    extraReturningColumns?: ColumnMetadata[]
    returning?: string[]
    valuesSet?: ObjectLiteral | ObjectLiteral[]
    whereEntities: ObjectLiteral[]
    queryType?: "update" | "soft-delete" | "restore"
    transformFrom?: (column: ColumnMetadata, value: unknown) => unknown
}) {
    const primaryColumns = options.columns.filter((c) => c.isPrimary)
    const metadata = {
        target: class FakeEntity {},
        columns: options.columns,
        primaryColumns,
        findColumnsWithPropertyPath: (path: string) =>
            options.columns.filter((c) => c.propertyPath === path),
        findColumnWithDatabaseName: (name: string) =>
            options.columns.find((c) => c.databaseName === name),
        getEntityIdMap: (entity: ObjectLiteral) =>
            primaryColumns.reduce<ObjectLiteral | undefined>((map, column) => {
                if (!map) return undefined
                const value = column.getEntityValueMap(entity)
                if (value === undefined || value === null) return undefined
                return OrmUtils.mergeDeep(map, value)
            }, {}),
    } as unknown as EntityMetadata

    const expressionMap = {
        queryType: options.queryType ?? "update",
        updateEntity: true,
        returning: options.returning,
        extraReturningColumns: options.extraReturningColumns ?? [],
        valuesSet: options.valuesSet,
        whereEntities: options.whereEntities,
        mainAlias: {
            hasMetadata: true,
            metadata,
        },
    } as unknown as QueryExpressionMap

    const queryRunner = {
        dataSource: {
            driver: {
                options: { type: "oracle" },
                isReturningSqlSupported: () => true,
                createGeneratedMap: (
                    meta: EntityMetadata,
                    row: ObjectLiteral,
                ) => {
                    return Object.keys(row).reduce<ObjectLiteral>(
                        (map, key) => {
                            const column = meta.findColumnWithDatabaseName(key)
                            if (column) {
                                const value = options.transformFrom
                                    ? options.transformFrom(column, row[key])
                                    : row[key]
                                OrmUtils.mergeDeep(
                                    map,
                                    column.createValueMap(value),
                                )
                            }
                            return map
                        },
                        {},
                    )
                },
            },
        },
        manager: {
            merge: (
                _target: unknown,
                entity: ObjectLiteral,
                partial: ObjectLiteral,
            ) => Object.assign(entity, partial),
        },
    } as unknown as QueryRunner

    return { expressionMap, queryRunner }
}

describe("ReturningResultsEntityUpdator (Oracle structured UPDATE RETURNING)", () => {
    it("matches out-of-order outBinds to entities by primary key and strips internal key binds", async () => {
        const idCol = makeColumn("id", "item_id", true)
        const titleCol = makeColumn("title", "post_title")
        const updateDateCol = makeColumn("updateDate", "updated_at")
        const versionCol = makeColumn("version", "item_version")

        const date1 = new Date("2026-01-01T00:00:00.000Z")
        const date2 = new Date("2026-01-02T00:00:00.000Z")
        const first = { id: 1, title: "old-1", updateDate: date1, version: 1 }
        const second = { id: 2, title: "old-2", updateDate: date1, version: 5 }

        const transformCalls: string[] = []
        const { expressionMap, queryRunner } = makeFixture({
            columns: [idCol, titleCol, updateDateCol, versionCol],
            returning: ["title", "version", "title"],
            extraReturningColumns: [updateDateCol, versionCol],
            whereEntities: [first, second],
            transformFrom: (col, value) => {
                transformCalls.push(col.databaseName)
                return value
            },
        })

        expect(
            getOracleUpdateReturningColumns(expressionMap).allColumns.map(
                (col) => col.databaseName,
            ),
        ).to.deep.equal(["post_title", "item_version", "updated_at", "item_id"])

        const updateResult = new UpdateResult()
        // Returned rows are in [second, first] order while input is [first, second]
        updateResult.raw = [
            ["after-2", "after-1"],
            [6, 2],
            [date2, date1],
            [2, 1],
        ]

        const updator = new ReturningResultsEntityUpdator(
            queryRunner,
            expressionMap,
        )
        await updator.update(updateResult, [first, second])

        expect(updateResult.raw).to.deep.equal([
            { post_title: "after-2", item_version: 6, updated_at: date2 },
            { post_title: "after-1", item_version: 2, updated_at: date1 },
        ])
        expect(first).to.deep.equal({
            id: 1,
            title: "after-1",
            updateDate: date1,
            version: 2,
        })
        expect(second).to.deep.equal({
            id: 2,
            title: "after-2",
            updateDate: date2,
            version: 6,
        })
        expect(updateResult.generatedMaps).to.deep.equal([
            { title: "after-1", version: 2, updateDate: date1 },
            { title: "after-2", version: 6, updateDate: date2 },
        ])
        // Each column value across 2 rows is hydrated exactly once
        expect(transformCalls).to.have.length(8)
    })

    it("handles partial composite primary key overlap without leaking non-requested key columns", async () => {
        const tenantIdCol = makeColumn("tenantId", "tenant_id", true)
        const itemCodeCol = makeColumn("itemCode", "item_code", true)
        const titleCol = makeColumn("title", "item_title")
        const versionCol = makeColumn("version", "item_version")

        const first = { tenantId: 1, itemCode: "A", title: "old-a", version: 1 }
        const missing = {
            tenantId: 9,
            itemCode: "MISSING",
            title: "stay",
            version: 99,
        }
        const second = {
            tenantId: 2,
            itemCode: "B",
            title: "old-b",
            version: 5,
        }

        const { expressionMap, queryRunner } = makeFixture({
            columns: [tenantIdCol, itemCodeCol, titleCol, versionCol],
            returning: ["tenantId", "title"],
            extraReturningColumns: [versionCol],
            whereEntities: [missing, first, second],
        })

        expect(
            getOracleUpdateReturningColumns(expressionMap).allColumns.map(
                (col) => col.databaseName,
            ),
        ).to.deep.equal([
            "tenant_id",
            "item_title",
            "item_version",
            "item_code",
        ])

        const updateResult = new UpdateResult()
        updateResult.raw = [
            [2, 1],
            ["new-b", "new-a"],
            [6, 2],
            ["B", "A"],
        ]

        const updator = new ReturningResultsEntityUpdator(
            queryRunner,
            expressionMap,
        )
        await updator.update(updateResult, [missing, first, second])

        expect(updateResult.raw).to.deep.equal([
            { tenant_id: 2, item_title: "new-b", item_version: 6 },
            { tenant_id: 1, item_title: "new-a", item_version: 2 },
        ])
        expect(missing).to.deep.equal({
            tenantId: 9,
            itemCode: "MISSING",
            title: "stay",
            version: 99,
        })
        expect(first.version).to.equal(2)
        expect(second.version).to.equal(6)
        expect(updateResult.generatedMaps).to.deep.equal([
            { tenantId: 1, title: "new-a", version: 2 },
            { tenantId: 2, title: "new-b", version: 6 },
        ])
    })

    it("handles zero-row outBinds and leaves raw untouched when shape does not match", async () => {
        const idCol = makeColumn("id", "id", true)
        const versionCol = makeColumn("version", "version")
        const missing = { id: 42, version: 7 }

        const { expressionMap, queryRunner } = makeFixture({
            columns: [idCol, versionCol],
            extraReturningColumns: [versionCol],
            whereEntities: [missing],
        })

        const updator = new ReturningResultsEntityUpdator(
            queryRunner,
            expressionMap,
        )

        const emptyResult = new UpdateResult()
        emptyResult.raw = [[], []]
        await updator.update(emptyResult, [missing])

        expect(emptyResult.raw).to.deep.equal([])
        expect(emptyResult.generatedMaps).to.deep.equal([])
        expect(missing.version).to.equal(7)

        const unexpectedResult = new UpdateResult()
        unexpectedResult.raw = [{ version: 9 }]
        await updator.update(unexpectedResult, [missing])

        expect(unexpectedResult.raw).to.deep.equal([{ version: 9 }])
        expect(unexpectedResult.generatedMaps).to.deep.equal([])
        expect(missing.version).to.equal(7)
    })

    it("matches a single entity when valuesSet updates its primary key with a literal value", async () => {
        const idCol = makeColumn("id", "id", true)
        const titleCol = makeColumn("title", "title")
        const versionCol = makeColumn("version", "version")

        const implicitEntity = { id: 1, title: "before", version: 1 }
        const implicitFixture = makeFixture({
            columns: [idCol, titleCol, versionCol],
            extraReturningColumns: [versionCol],
            valuesSet: { id: 10, title: "after" },
            whereEntities: [implicitEntity],
        })
        const implicitResult = new UpdateResult()
        implicitResult.raw = [[2], [10]]

        await new ReturningResultsEntityUpdator(
            implicitFixture.queryRunner,
            implicitFixture.expressionMap,
        ).update(implicitResult, [implicitEntity])

        expect(implicitResult.raw).to.deep.equal([{ version: 2 }])
        expect(implicitResult.generatedMaps).to.deep.equal([{ version: 2 }])
        expect(implicitEntity).to.deep.equal({
            id: 1,
            title: "before",
            version: 2,
        })

        const explicitEntity = { id: 2, title: "before", version: 5 }
        const explicitFixture = makeFixture({
            columns: [idCol, titleCol, versionCol],
            returning: ["id", "version"],
            extraReturningColumns: [versionCol],
            valuesSet: { id: 20, title: "after" },
            whereEntities: [explicitEntity],
        })
        const explicitResult = new UpdateResult()
        explicitResult.raw = [[20], [6]]

        await new ReturningResultsEntityUpdator(
            explicitFixture.queryRunner,
            explicitFixture.expressionMap,
        ).update(explicitResult, [explicitEntity])

        expect(explicitResult.raw).to.deep.equal([{ id: 20, version: 6 }])
        expect(explicitResult.generatedMaps).to.deep.equal([
            { id: 20, version: 6 },
        ])
        expect(explicitEntity).to.deep.equal({
            id: 20,
            title: "before",
            version: 6,
        })
    })

    it("matches composite primary key batch rows when valuesSet updates a shared primary key column", async () => {
        const tenantIdCol = makeColumn("tenantId", "tenant_id", true)
        const itemCodeCol = makeColumn("itemCode", "item_code", true)
        const titleCol = makeColumn("title", "item_title")
        const versionCol = makeColumn("version", "item_version")

        const first = {
            tenantId: 1,
            itemCode: "A",
            title: "old-a",
            version: 1,
        }
        const second = {
            tenantId: 2,
            itemCode: "B",
            title: "old-b",
            version: 5,
        }
        const missing = {
            tenantId: 9,
            itemCode: "MISSING",
            title: "stay",
            version: 99,
        }

        const { expressionMap, queryRunner } = makeFixture({
            columns: [tenantIdCol, itemCodeCol, titleCol, versionCol],
            returning: ["title"],
            extraReturningColumns: [versionCol],
            valuesSet: { tenantId: 20, title: "moved" },
            whereEntities: [missing, second, first],
        })

        const updateResult = new UpdateResult()
        // Returned rows arrive in [first, second] order with the updated tenantId
        updateResult.raw = [
            ["moved", "moved"],
            [2, 6],
            [20, 20],
            ["A", "B"],
        ]

        await new ReturningResultsEntityUpdator(
            queryRunner,
            expressionMap,
        ).update(updateResult, [missing, second, first])

        expect(updateResult.raw).to.deep.equal([
            { item_title: "moved", item_version: 2 },
            { item_title: "moved", item_version: 6 },
        ])
        expect(missing).to.deep.equal({
            tenantId: 9,
            itemCode: "MISSING",
            title: "stay",
            version: 99,
        })
        expect(second).to.deep.equal({
            tenantId: 2,
            itemCode: "B",
            title: "moved",
            version: 6,
        })
        expect(first).to.deep.equal({
            tenantId: 1,
            itemCode: "A",
            title: "moved",
            version: 2,
        })
        expect(updateResult.generatedMaps).to.deep.equal([
            { title: "moved", version: 6 },
            { title: "moved", version: 2 },
        ])
    })

    it("falls back to the single returned row for a SQL expression primary key update only when unambiguous", async () => {
        const idCol = makeColumn("id", "id", true)
        const titleCol = makeColumn("title", "title")
        const versionCol = makeColumn("version", "version")

        const single = { id: 1, title: "before", version: 1 }
        const singleFixture = makeFixture({
            columns: [idCol, titleCol, versionCol],
            returning: ["id", "version"],
            extraReturningColumns: [versionCol],
            valuesSet: { id: () => '"id" + 100', title: "after" },
            whereEntities: [single],
        })
        const singleResult = new UpdateResult()
        singleResult.raw = [[101], [2]]

        await new ReturningResultsEntityUpdator(
            singleFixture.queryRunner,
            singleFixture.expressionMap,
        ).update(singleResult, [single])

        expect(singleResult.raw).to.deep.equal([{ id: 101, version: 2 }])
        expect(singleResult.generatedMaps).to.deep.equal([
            { id: 101, version: 2 },
        ])
        expect(single).to.deep.equal({ id: 101, title: "before", version: 2 })

        const first = { id: 1, title: "one", version: 1 }
        const second = { id: 2, title: "two", version: 5 }
        const batchFixture = makeFixture({
            columns: [idCol, titleCol, versionCol],
            returning: ["id", "version"],
            extraReturningColumns: [versionCol],
            valuesSet: { id: () => '"id" + 100', title: "after" },
            whereEntities: [first, second],
        })
        const batchResult = new UpdateResult()
        batchResult.raw = [
            [102, 101],
            [6, 2],
        ]

        await new ReturningResultsEntityUpdator(
            batchFixture.queryRunner,
            batchFixture.expressionMap,
        ).update(batchResult, [first, second])

        expect(batchResult.generatedMaps).to.deep.equal([])
        expect(first.version).to.equal(1)
        expect(second.version).to.equal(5)
    })

    it("does not match a redirected row when valuesSet does not update the primary key", async () => {
        const idCol = makeColumn("id", "id", true)
        const titleCol = makeColumn("title", "title")
        const versionCol = makeColumn("version", "version")

        const first = { id: 1, title: "first", version: 1 }
        const { expressionMap, queryRunner } = makeFixture({
            columns: [idCol, titleCol, versionCol],
            returning: ["title", "version"],
            extraReturningColumns: [versionCol],
            valuesSet: { id: undefined, title: "after" },
            whereEntities: [first],
        })
        const updateResult = new UpdateResult()
        // Returned row belongs to id 2, not id 1
        updateResult.raw = [["after"], [6], [2]]

        await new ReturningResultsEntityUpdator(
            queryRunner,
            expressionMap,
        ).update(updateResult, [first])

        expect(updateResult.raw).to.deep.equal([{ title: "after", version: 6 }])
        expect(updateResult.generatedMaps).to.deep.equal([])
        expect(first).to.deep.equal({ id: 1, title: "first", version: 1 })
    })
})
