import type { ObjectLiteral } from "../common/ObjectLiteral"
import type { QueryRunner } from "../query-runner/QueryRunner"
import type { QueryExpressionMap } from "./QueryExpressionMap"
import type { ColumnMetadata } from "../metadata/ColumnMetadata"
import type { UpdateResult } from "./result/UpdateResult"
import type { InsertResult } from "./result/InsertResult"
import { TypeORMError } from "../error"
import { OrmUtils } from "../util/OrmUtils"

export interface OracleUpdateReturningColumns {
    publicColumns: ColumnMetadata[]
    matchKeyColumns: ColumnMetadata[]
    allColumns: ColumnMetadata[]
}

/**
 * Returns the column layout used for structured Oracle UPDATE, soft-delete,
 * and restore RETURNING clauses when entities must be refreshed from the rows.
 *
 * @param expressionMap Query expression map for the update operation.
 * @returns Public columns, internal primary key columns, and combined bind order.
 */
export function getOracleUpdateReturningColumns(
    expressionMap: QueryExpressionMap,
): OracleUpdateReturningColumns {
    const metadata = expressionMap.mainAlias?.hasMetadata
        ? expressionMap.mainAlias.metadata
        : undefined
    if (
        !metadata ||
        !expressionMap.updateEntity ||
        expressionMap.whereEntities.length === 0 ||
        typeof expressionMap.returning === "string" ||
        (expressionMap.queryType !== "update" &&
            expressionMap.queryType !== "soft-delete" &&
            expressionMap.queryType !== "restore")
    ) {
        return { publicColumns: [], matchKeyColumns: [], allColumns: [] }
    }

    const publicColumns: ColumnMetadata[] = []
    const pushUnique = (column: ColumnMetadata) => {
        if (!publicColumns.includes(column)) {
            publicColumns.push(column)
        }
    }

    if (Array.isArray(expressionMap.returning)) {
        for (const columnPath of expressionMap.returning) {
            for (const column of metadata.findColumnsWithPropertyPath(
                columnPath,
            )) {
                pushUnique(column)
            }
        }
    }

    for (const column of expressionMap.extraReturningColumns) {
        pushUnique(column)
    }

    if (publicColumns.length === 0) {
        return { publicColumns: [], matchKeyColumns: [], allColumns: [] }
    }

    const matchKeyColumns = metadata.primaryColumns.filter(
        (column) => !publicColumns.includes(column),
    )

    return {
        publicColumns,
        matchKeyColumns,
        allColumns: [...publicColumns, ...matchKeyColumns],
    }
}

/**
 * Updates entity with returning results in the entity insert and update operations.
 */
export class ReturningResultsEntityUpdator {
    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(
        protected queryRunner: QueryRunner,
        protected expressionMap: QueryExpressionMap,
    ) {}

    // -------------------------------------------------------------------------
    // Public Methods
    // -------------------------------------------------------------------------

    /**
     * Updates entities with a special columns after updation query execution.
     *
     * @param updateResult
     * @param entities
     */
    async update(
        updateResult: UpdateResult,
        entities: ObjectLiteral[],
    ): Promise<void> {
        const metadata = this.expressionMap.mainAlias!.metadata
        const driver = this.queryRunner.dataSource.driver

        if (
            driver.options.type === "oracle" &&
            typeof this.expressionMap.returning !== "string" &&
            driver.isReturningSqlSupported("update")
        ) {
            this.updateOracleReturningResults(updateResult, entities)
            return
        }

        // A custom Oracle RETURNING clause defines its own output binds, so the
        // result cannot be mapped back to entity columns. The raw result is left
        // untouched and the entities are reloaded with a separate query instead.
        const canUseReturningResult =
            driver.isReturningSqlSupported("update") &&
            !(
                driver.options.type === "oracle" &&
                typeof this.expressionMap.returning === "string"
            )

        await Promise.all(
            entities.map(async (entity, entityIndex) => {
                // if database supports returning/output statement then we already should have updating values in the raw data returned by insert query
                if (canUseReturningResult) {
                    const result = Array.isArray(updateResult.raw)
                        ? updateResult.raw[entityIndex]
                        : updateResult.raw
                    const returningColumns =
                        this.queryRunner.dataSource.driver.createGeneratedMap(
                            metadata,
                            result,
                        )
                    if (returningColumns) {
                        this.queryRunner.manager.merge(
                            metadata.target as any,
                            entity,
                            returningColumns,
                        )
                        updateResult.generatedMaps.push(returningColumns)
                    }
                } else {
                    // for driver which do not support returning/output statement (or when its result cannot be mapped) we need to perform separate query and load what we need
                    const updationColumns =
                        this.expressionMap.extraReturningColumns
                    if (updationColumns.length > 0) {
                        // get entity id by which we will get needed data
                        const entityId =
                            this.expressionMap.mainAlias!.metadata.getEntityIdMap(
                                entity,
                            )
                        if (!entityId)
                            throw new TypeORMError(
                                `Cannot update entity because entity id is not set in the entity.`,
                            )

                        // execute query to get needed data
                        const loadedReturningColumns =
                            (await this.queryRunner.manager
                                .createQueryBuilder()
                                .select(
                                    metadata.primaryColumns.map(
                                        (column) =>
                                            metadata.targetName +
                                            "." +
                                            column.propertyPath,
                                    ),
                                )
                                .addSelect(
                                    updationColumns.map(
                                        (column) =>
                                            metadata.targetName +
                                            "." +
                                            column.propertyPath,
                                    ),
                                )
                                .from(metadata.target, metadata.targetName)
                                .where(entityId)
                                .withDeleted()
                                .setOption("create-pojo") // use POJO because created object can contain default values, e.g. property = null and those properties might be overridden by merge process
                                .getOne()) as any

                        if (loadedReturningColumns) {
                            this.queryRunner.manager.merge(
                                metadata.target as any,
                                entity,
                                loadedReturningColumns,
                            )
                            updateResult.generatedMaps.push(
                                loadedReturningColumns,
                            )
                        }
                    }
                }
            }),
        )
    }

    /**
     * Updates entities with a special columns after insertion query execution.
     *
     * @param insertResult
     * @param entities
     */
    async insert(
        insertResult: InsertResult,
        entities: ObjectLiteral[],
    ): Promise<void> {
        const metadata = this.expressionMap.mainAlias!.metadata
        let insertionColumns = metadata.getInsertionReturningColumns()

        // to prevent extra select SQL execution for databases not supporting RETURNING
        // in the case if we have generated column and it's value returned by underlying driver
        // we remove this column from the insertionColumns list
        const needToCheckGenerated =
            this.queryRunner.dataSource.driver.isReturningSqlSupported("insert")
        insertionColumns = insertionColumns.filter((column) => {
            if (!column.isGenerated) return true
            return needToCheckGenerated === true
        })

        const generatedMaps = entities.map((entity, entityIndex) => {
            if (
                Array.isArray(insertResult.raw) &&
                this.expressionMap.extraReturningColumns.length > 0
            ) {
                if (
                    this.queryRunner.dataSource.driver.options.type === "oracle"
                ) {
                    insertResult.raw = insertResult.raw.reduce(
                        (newRaw, rawItem, rawItemIndex) => {
                            newRaw[
                                this.expressionMap.extraReturningColumns[
                                    rawItemIndex
                                ].databaseName
                            ] = rawItem[0]
                            return newRaw
                        },
                        {} as ObjectLiteral,
                    )
                } else if (
                    this.queryRunner.dataSource.driver.options.type ===
                    "spanner"
                ) {
                    insertResult.raw = insertResult.raw[0]
                }
            }

            // get all values generated by a database for us
            const result = Array.isArray(insertResult.raw)
                ? insertResult.raw[entityIndex]
                : insertResult.raw

            const generatedMap =
                this.queryRunner.dataSource.driver.createGeneratedMap(
                    metadata,
                    result,
                    entityIndex,
                    entities.length,
                ) ?? {}

            if (entityIndex in this.expressionMap.locallyGenerated) {
                this.queryRunner.manager.merge(
                    metadata.target as any,
                    generatedMap,
                    this.expressionMap.locallyGenerated[entityIndex],
                )
            }

            this.queryRunner.manager.merge(
                metadata.target as any,
                entity,
                generatedMap,
            )

            return generatedMap
        })

        // for postgres and mssql we use returning/output statement to get values of inserted default and generated values
        // for other drivers we have to re-select this data from the database
        if (
            insertionColumns.length > 0 &&
            !this.queryRunner.dataSource.driver.isReturningSqlSupported(
                "insert",
            )
        ) {
            const entityIds = entities.map((entity) => {
                const entityId = metadata.getEntityIdMap(entity)!

                // We have to check for an empty `entityId` - if we don't, the query against the database
                // effectively drops the `where` clause entirely and the first record will be returned -
                // not what we want at all.
                if (!entityId)
                    throw new TypeORMError(
                        `Cannot update entity because entity id is not set in the entity.`,
                    )

                return entityId
            })

            // to select just inserted entities we need a criteria to select by.
            // for newly inserted entities in drivers which do not support returning statement
            // row identifier can only be an increment column
            // (since its the only thing that can be generated by those databases)
            // or (and) other primary key which is defined by a user and inserted value has it

            const returningResult: any = await this.queryRunner.manager
                .createQueryBuilder()
                .select(
                    metadata.primaryColumns.map(
                        (column) =>
                            metadata.targetName + "." + column.propertyPath,
                    ),
                )
                .addSelect(
                    insertionColumns.map(
                        (column) =>
                            metadata.targetName + "." + column.propertyPath,
                    ),
                )
                .from(metadata.target, metadata.targetName)
                .where(entityIds)
                .setOption("create-pojo") // use POJO because created object can contain default values, e.g. property = null and those properties might be overridden by merge process
                .getMany()

            entities.forEach((entity, entityIndex) => {
                this.queryRunner.manager.merge(
                    metadata.target as any,
                    generatedMaps[entityIndex],
                    returningResult[entityIndex],
                )

                this.queryRunner.manager.merge(
                    metadata.target as any,
                    entity,
                    returningResult[entityIndex],
                )
            })
        }

        entities.forEach((entity, entityIndex) => {
            const entityId = metadata.getEntityIdMap(entity)!
            insertResult.identifiers.push(entityId)
            insertResult.generatedMaps.push(generatedMaps[entityIndex])
        })
    }

    /**
     * Converts Oracle column-oriented outBinds from structured UPDATE,
     * soft-delete, or restore RETURNING clauses into row objects, strips
     * internal primary key binds, and matches each returned row back to its
     * entity by primary key.
     *
     * @param updateResult Update result containing Oracle column-oriented outBinds.
     * @param entities Entities supplied to `whereEntity()` to refresh in place.
     */
    private updateOracleReturningResults(
        updateResult: UpdateResult,
        entities: ObjectLiteral[],
    ): void {
        const metadata = this.expressionMap.mainAlias!.metadata
        const driver = this.queryRunner.dataSource.driver
        const { publicColumns, matchKeyColumns, allColumns } =
            getOracleUpdateReturningColumns(this.expressionMap)

        if (
            allColumns.length === 0 ||
            !Array.isArray(updateResult.raw) ||
            updateResult.raw.length === 0 ||
            updateResult.raw.length !== allColumns.length ||
            !updateResult.raw.every(Array.isArray)
        ) {
            return
        }

        const outBinds = updateResult.raw as unknown[][]
        const rowCount = outBinds[0].length
        const publicRows: ObjectLiteral[] = []
        const rowsWithKeys: {
            idMap: ObjectLiteral | undefined
            generatedMap: ObjectLiteral | undefined
        }[] = []

        for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
            const publicRow: ObjectLiteral = {}
            const matchKeyRow: ObjectLiteral = {}

            for (
                let columnIndex = 0;
                columnIndex < allColumns.length;
                columnIndex++
            ) {
                const column = allColumns[columnIndex]
                const value = outBinds[columnIndex][rowIndex]
                if (columnIndex < publicColumns.length) {
                    publicRow[column.databaseName] = value
                } else {
                    matchKeyRow[column.databaseName] = value
                }
            }

            const generatedMap = driver.createGeneratedMap(metadata, publicRow)
            let idMap: ObjectLiteral | undefined
            if (matchKeyColumns.length === 0) {
                idMap = generatedMap
                    ? metadata.getEntityIdMap(generatedMap)
                    : undefined
            } else {
                const matchKeyMap = driver.createGeneratedMap(
                    metadata,
                    matchKeyRow,
                )
                idMap = metadata.primaryColumns.reduce<
                    ObjectLiteral | undefined
                >((map, primaryColumn) => {
                    if (!map) return undefined
                    const source = matchKeyColumns.includes(primaryColumn)
                        ? matchKeyMap
                        : generatedMap
                    const value = source
                        ? primaryColumn.getEntityValueMap(source)
                        : undefined
                    if (value === undefined || value === null) return undefined
                    return OrmUtils.mergeDeep(map, value)
                }, {})
            }

            publicRows.push(publicRow)
            rowsWithKeys.push({ idMap, generatedMap })
        }

        updateResult.raw = publicRows

        const valuesSet =
            this.expressionMap.queryType === "update"
                ? this.expressionMap.valuesSet
                : undefined
        const updatedPrimaryKeyMaps: ObjectLiteral[] = []
        let hasDynamicPrimaryKeyUpdate = false

        if (
            valuesSet &&
            typeof valuesSet === "object" &&
            !Array.isArray(valuesSet)
        ) {
            for (const primaryColumn of metadata.primaryColumns) {
                if (primaryColumn.isUpdate === false) continue

                const value = primaryColumn.getEntityValue(valuesSet)
                if (value === undefined) continue

                if (typeof value === "function") {
                    hasDynamicPrimaryKeyUpdate = true
                } else {
                    updatedPrimaryKeyMaps.push(
                        primaryColumn.createValueMap(value),
                    )
                }
            }
        }

        for (const entity of entities) {
            const entityIdMap = metadata.getEntityIdMap(entity)
            if (!entityIdMap) continue

            const expectedIdMap =
                updatedPrimaryKeyMaps.length > 0
                    ? OrmUtils.mergeDeep(
                          {} as ObjectLiteral,
                          entityIdMap,
                          ...updatedPrimaryKeyMaps,
                      )
                    : entityIdMap

            const matchedRow =
                rowsWithKeys.find(
                    (entry) =>
                        entry.idMap !== undefined &&
                        OrmUtils.compareIds(expectedIdMap, entry.idMap),
                ) ??
                (hasDynamicPrimaryKeyUpdate &&
                entities.length === 1 &&
                rowsWithKeys.length === 1
                    ? rowsWithKeys[0]
                    : undefined)
            if (!matchedRow?.generatedMap) continue

            this.queryRunner.manager.merge(
                metadata.target as any,
                entity,
                matchedRow.generatedMap,
            )
            updateResult.generatedMaps.push(matchedRow.generatedMap)
        }
    }

    /**
     * Columns we need to be returned from the database when we update entity.
     */
    getUpdationReturningColumns(): ColumnMetadata[] {
        return this.expressionMap.mainAlias!.metadata.columns.filter(
            (column) => {
                return (
                    column.asExpression !== undefined ||
                    column.isUpdateDate ||
                    column.isVersion
                )
            },
        )
    }

    /**
     * Columns we need to be returned from the database when we soft delete and restore entity.
     */
    getSoftDeletionReturningColumns(): ColumnMetadata[] {
        return this.expressionMap.mainAlias!.metadata.columns.filter(
            (column) => {
                return (
                    column.asExpression !== undefined ||
                    column.isUpdateDate ||
                    column.isVersion ||
                    column.isDeleteDate
                )
            },
        )
    }
}
