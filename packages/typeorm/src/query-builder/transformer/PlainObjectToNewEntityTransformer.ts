import type { ColumnMetadata } from "../../metadata/ColumnMetadata"
import type { EntityMetadata } from "../../metadata/EntityMetadata"
import type { ObjectLiteral } from "../../common/ObjectLiteral"
import { ObjectUtils } from "../../util/ObjectUtils"

type PrimitiveKey = string | number | boolean | bigint
type CompositeIndex = Map<PrimitiveKey, CompositeIndex | ObjectLiteral>

/**
 * Transforms plain old javascript object
 * Entity is constructed based on its entity metadata.
 */
export class PlainObjectToNewEntityTransformer {
    // -------------------------------------------------------------------------
    // Public Methods
    // -------------------------------------------------------------------------

    transform<T extends ObjectLiteral>(
        newEntity: T,
        object: ObjectLiteral,
        metadata: EntityMetadata,
        getLazyRelationsPromiseValue: boolean = false,
    ): T {
        // console.log("groupAndTransform entity:", newEntity);
        // console.log("groupAndTransform object:", object);
        this.groupAndTransform(
            newEntity,
            object,
            metadata,
            getLazyRelationsPromiseValue,
        )
        // console.log("result:", newEntity);
        return newEntity
    }

    // -------------------------------------------------------------------------
    // Private Methods
    // -------------------------------------------------------------------------

    /**
     * Since db returns a duplicated rows of the data where accuracies of the same object can be duplicated
     * we need to group our result and we must have some unique id (primary key in our case)
     *
     * @param entity
     * @param object
     * @param metadata
     * @param getLazyRelationsPromiseValue
     */
    private groupAndTransform(
        entity: ObjectLiteral,
        object: ObjectLiteral,
        metadata: EntityMetadata,
        getLazyRelationsPromiseValue: boolean = false,
    ): void {
        // console.log("groupAndTransform entity:", entity);
        // console.log("groupAndTransform object:", object);

        // copy regular column properties from the given object
        metadata.nonVirtualColumns.forEach((column) => {
            const objectColumnValue = column.getEntityValue(object)
            if (objectColumnValue !== undefined)
                column.setEntityValue(entity, objectColumnValue)
        })

        // // copy relation properties from the given object
        if (metadata.relations.length) {
            metadata.relations.forEach((relation) => {
                let entityRelatedValue = relation.getEntityValue(entity)
                const objectRelatedValue = relation.getEntityValue(
                    object,
                    getLazyRelationsPromiseValue,
                )
                if (objectRelatedValue === undefined) return

                if (relation.isOneToMany || relation.isManyToMany) {
                    if (!Array.isArray(objectRelatedValue)) return

                    if (!entityRelatedValue) {
                        entityRelatedValue = []
                        relation.setEntityValue(entity, entityRelatedValue)
                    }

                    if (objectRelatedValue.length === 0) return

                    const existingEntities =
                        entityRelatedValue as ObjectLiteral[]
                    const primaryColumns =
                        relation.inverseEntityMetadata.primaryColumns
                    const canIndex =
                        primaryColumns.length > 0 &&
                        primaryColumns.every(
                            (column) =>
                                !column.relationMetadata &&
                                !column.referencedColumn,
                        )
                    const scalarIndex =
                        canIndex && primaryColumns.length === 1
                            ? new Map<PrimitiveKey, ObjectLiteral>()
                            : undefined
                    const compositeIndex =
                        canIndex && primaryColumns.length > 1
                            ? new Map<
                                  PrimitiveKey,
                                  CompositeIndex | ObjectLiteral
                              >()
                            : undefined

                    // Index existing entities once; only record the first match per key
                    // to preserve Array.prototype.find() semantics on duplicate IDs.
                    if (scalarIndex || compositeIndex) {
                        for (const existingItem of existingEntities) {
                            const keys = this.extractPrimitiveKeys(
                                existingItem,
                                primaryColumns,
                            )
                            if (!keys) continue

                            if (scalarIndex) {
                                if (!scalarIndex.has(keys[0])) {
                                    scalarIndex.set(keys[0], existingItem)
                                }
                            } else if (compositeIndex) {
                                this.setInCompositeIndex(
                                    compositeIndex,
                                    keys,
                                    existingItem,
                                )
                            }
                        }
                    }

                    objectRelatedValue.forEach((objectRelatedValueItem) => {
                        const keys =
                            scalarIndex || compositeIndex
                                ? this.extractPrimitiveKeys(
                                      objectRelatedValueItem,
                                      primaryColumns,
                                  )
                                : undefined

                        let objectRelatedValueEntity: ObjectLiteral | undefined
                        if (keys) {
                            objectRelatedValueEntity = scalarIndex
                                ? scalarIndex.get(keys[0])
                                : this.findInCompositeIndex(
                                      compositeIndex!,
                                      keys,
                                  )
                        } else {
                            // Fall back to compareEntities() for missing/incomplete IDs or
                            // object-valued components (e.g. Date, Buffer, Uint8Array).
                            objectRelatedValueEntity = existingEntities.find(
                                (entityRelatedValueItem) => {
                                    return relation.inverseEntityMetadata.compareEntities(
                                        objectRelatedValueItem,
                                        entityRelatedValueItem,
                                    )
                                },
                            )
                        }

                        const inverseEntityMetadata =
                            relation.inverseEntityMetadata.findInheritanceMetadata(
                                objectRelatedValueItem,
                            )

                        // if such item already exist then merge new data into it, if its not we create a new entity and merge it into the array
                        if (!objectRelatedValueEntity) {
                            const createdEntity: ObjectLiteral =
                                inverseEntityMetadata.create(undefined, {
                                    fromDeserializer: true,
                                })
                            objectRelatedValueEntity = createdEntity
                            existingEntities.push(createdEntity)

                            if (keys) {
                                if (scalarIndex) {
                                    if (!scalarIndex.has(keys[0])) {
                                        scalarIndex.set(keys[0], createdEntity)
                                    }
                                } else if (compositeIndex) {
                                    this.setInCompositeIndex(
                                        compositeIndex,
                                        keys,
                                        createdEntity,
                                    )
                                }
                            }
                        }

                        this.groupAndTransform(
                            objectRelatedValueEntity,
                            objectRelatedValueItem,
                            inverseEntityMetadata,
                            getLazyRelationsPromiseValue,
                        )
                    })
                } else {
                    // if related object isn't an object (direct relation id for example)
                    // we just set it to the entity relation, we don't need anything more from it
                    // however we do it only if original entity does not have this relation set to object
                    // to prevent full overriding of objects
                    if (!ObjectUtils.isObject(objectRelatedValue)) {
                        if (!ObjectUtils.isObject(entityRelatedValue))
                            relation.setEntityValue(entity, objectRelatedValue)
                        return
                    }

                    const inverseEntityMetadata =
                        relation.inverseEntityMetadata.findInheritanceMetadata(
                            objectRelatedValue,
                        )

                    if (!entityRelatedValue) {
                        entityRelatedValue = inverseEntityMetadata.create(
                            undefined,
                            {
                                fromDeserializer: true,
                            },
                        )
                        relation.setEntityValue(entity, entityRelatedValue)
                    }

                    this.groupAndTransform(
                        entityRelatedValue,
                        objectRelatedValue,
                        inverseEntityMetadata,
                        getLazyRelationsPromiseValue,
                    )
                }
            })
        }
    }

    /**
     * Extracts primitive primary-key components for Map-based indexing.
     * Returns undefined if any component is missing or not a supported primitive,
     * so callers fall back to EntityMetadata.compareEntities().
     *
     * @param entity
     * @param primaryColumns
     */
    private extractPrimitiveKeys(
        entity: ObjectLiteral,
        primaryColumns: ColumnMetadata[],
    ): PrimitiveKey[] | undefined {
        if (
            !entity ||
            typeof entity !== "object" ||
            primaryColumns.length === 0
        )
            return undefined

        const keys: PrimitiveKey[] = new Array(primaryColumns.length)
        for (let i = 0; i < primaryColumns.length; i++) {
            const value = primaryColumns[i].getEntityValue(entity)
            if (value === null || value === undefined) return undefined

            const type = typeof value
            if (
                type !== "string" &&
                type !== "number" &&
                type !== "boolean" &&
                type !== "bigint"
            ) {
                return undefined
            }

            if (type === "number" && Number.isNaN(value)) {
                return undefined
            }

            keys[i] = value as PrimitiveKey
        }
        return keys
    }

    private findInCompositeIndex(
        index: CompositeIndex,
        keys: PrimitiveKey[],
    ): ObjectLiteral | undefined {
        let current: CompositeIndex = index
        for (let i = 0; i < keys.length - 1; i++) {
            const next = current.get(keys[i])
            if (!(next instanceof Map)) return undefined
            current = next as CompositeIndex
        }
        // Leaf maps at depth primaryColumns.length - 1 only store entities,
        // so Map-subclass entities are returned directly without instanceof checks.
        return current.get(keys[keys.length - 1]) as ObjectLiteral | undefined
    }

    private setInCompositeIndex(
        index: CompositeIndex,
        keys: PrimitiveKey[],
        entity: ObjectLiteral,
    ): void {
        let current: CompositeIndex = index
        for (let i = 0; i < keys.length - 1; i++) {
            const key = keys[i]
            const existing = current.get(key)
            let next: CompositeIndex
            if (existing instanceof Map) {
                next = existing
            } else {
                next = new Map<PrimitiveKey, CompositeIndex | ObjectLiteral>()
                current.set(key, next)
            }
            current = next
        }
        const lastKey = keys[keys.length - 1]
        if (!current.has(lastKey)) {
            current.set(lastKey, entity)
        }
    }
}
