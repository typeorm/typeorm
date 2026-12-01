import type { EntityMetadata } from "../../metadata/EntityMetadata"
import type { ObjectLiteral } from "../../common/ObjectLiteral"
import { ObjectUtils } from "../../util/ObjectUtils"
import { OrmUtils } from "../../util/OrmUtils"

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

                    // index the items the entity already has by their primary key,
                    // so each item of the object is matched with a single lookup
                    const entityRelatedValueByKey = new Map<
                        string,
                        ObjectLiteral
                    >()
                    const indexByKey = (
                        entityRelatedValueItem: ObjectLiteral,
                    ) => {
                        const key = this.buildPrimaryKey(
                            relation.inverseEntityMetadata,
                            entityRelatedValueItem,
                        )
                        // the first item wins when several items share a key
                        if (
                            key !== undefined &&
                            !entityRelatedValueByKey.has(key)
                        )
                            entityRelatedValueByKey.set(
                                key,
                                entityRelatedValueItem,
                            )
                    }
                    entityRelatedValue.forEach(indexByKey)

                    objectRelatedValue.forEach((objectRelatedValueItem) => {
                        // check if we have this item from the merging object in the original entity we merge into
                        const key = this.buildPrimaryKey(
                            relation.inverseEntityMetadata,
                            objectRelatedValueItem,
                        )
                        const existingEntity =
                            key === undefined
                                ? undefined
                                : entityRelatedValueByKey.get(key)

                        const inverseEntityMetadata =
                            relation.inverseEntityMetadata.findInheritanceMetadata(
                                objectRelatedValueItem,
                            )

                        // if such item already exist then merge new data into it, if its not we create a new entity and merge it into the array
                        const objectRelatedValueEntity =
                            existingEntity ??
                            inverseEntityMetadata.create(undefined, {
                                fromDeserializer: true,
                            })
                        if (!existingEntity)
                            entityRelatedValue.push(objectRelatedValueEntity)

                        this.groupAndTransform(
                            objectRelatedValueEntity,
                            objectRelatedValueItem,
                            inverseEntityMetadata,
                            getLazyRelationsPromiseValue,
                        )

                        // a new entity has its primary key only after the transformation
                        if (!existingEntity)
                            indexByKey(objectRelatedValueEntity)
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
     * Builds a lookup key from the primary column values of the given entity.
     * Returns undefined if the entity cannot be identified: a primary column
     * is not set, or all of them are null.
     *
     * @param metadata metadata of the entity
     * @param entity entity or plain object to build the key for
     * @returns the key, or undefined if the entity cannot be identified
     */
    private buildPrimaryKey(
        metadata: EntityMetadata,
        entity: ObjectLiteral,
    ): string | undefined {
        if (!ObjectUtils.isObject(entity)) return undefined

        const keyValues: unknown[] = []
        let hasValue = false
        for (const primaryColumn of metadata.primaryColumns) {
            const value = primaryColumn.getEntityValue(entity)
            if (value === undefined) return undefined
            if (value !== null) hasValue = true

            keyValues.push(OrmUtils.serializeKeyValue(value))
        }

        return hasValue ? JSON.stringify(keyValues) : undefined
    }
}
