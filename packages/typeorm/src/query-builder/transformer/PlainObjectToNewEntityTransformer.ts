import type { EmbeddedMetadata } from "../../metadata/EmbeddedMetadata"
import type { EntityMetadata } from "../../metadata/EntityMetadata"
import type { ObjectLiteral } from "../../common/ObjectLiteral"
import { ObjectUtils } from "../../util/ObjectUtils"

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
            // columns of embedded arrays have a value for each item, they are copied below
            if (
                column.embeddedMetadata?.embeddedMetadataTree.some(
                    (embedded) => embedded.isArray,
                )
            )
                return

            const objectColumnValue = column.getEntityValue(object)
            if (objectColumnValue !== undefined)
                column.setEntityValue(entity, objectColumnValue)
        })

        // copy embedded arrays from the given object
        this.copyEmbeddedArrays(entity, object, metadata.embeddeds)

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

                    objectRelatedValue.forEach((objectRelatedValueItem) => {
                        // check if we have this item from the merging object in the original entity we merge into
                        let objectRelatedValueEntity = (
                            entityRelatedValue as any[]
                        ).find((entityRelatedValueItem) => {
                            return relation.inverseEntityMetadata.compareEntities(
                                objectRelatedValueItem,
                                entityRelatedValueItem,
                            )
                        })

                        const inverseEntityMetadata =
                            relation.inverseEntityMetadata.findInheritanceMetadata(
                                objectRelatedValueItem,
                            )

                        // if such item already exist then merge new data into it, if its not we create a new entity and merge it into the array
                        if (!objectRelatedValueEntity) {
                            objectRelatedValueEntity =
                                inverseEntityMetadata.create(undefined, {
                                    fromDeserializer: true,
                                })
                            entityRelatedValue.push(objectRelatedValueEntity)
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
     * Copies all embedded arrays, including the ones which are nested in other embeddeds.
     *
     * @param target
     * @param object
     * @param embeddeds
     */
    private copyEmbeddedArrays(
        target: ObjectLiteral,
        object: ObjectLiteral,
        embeddeds: EmbeddedMetadata[],
    ): void {
        embeddeds.forEach((embedded) => {
            const value = object[embedded.propertyName]
            if (embedded.isArray) {
                if (Array.isArray(value))
                    target[embedded.propertyName] = this.createEmbedded(
                        value,
                        embedded,
                    )
            } else if (
                ObjectUtils.isObject(value) &&
                this.hasEmbeddedArrays(embedded)
            ) {
                target[embedded.propertyName] ??= embedded.create()
                this.copyEmbeddedArrays(
                    target[embedded.propertyName],
                    value,
                    embedded.embeddeds,
                )
            }
        })
    }

    private hasEmbeddedArrays(embedded: EmbeddedMetadata): boolean {
        return embedded.embeddeds.some(
            (child) => child.isArray || this.hasEmbeddedArrays(child),
        )
    }

    /**
     * Creates the embedded object of the given value, or an array of them.
     *
     * @param value
     * @param embedded
     */
    private createEmbedded(value: any, embedded: EmbeddedMetadata): any {
        if (Array.isArray(value))
            return value.map((item) => this.createEmbedded(item, embedded))
        if (!ObjectUtils.isObject(value)) return value

        const object: ObjectLiteral = value
        const result = embedded.create()
        embedded.columns.forEach(({ propertyName, isVirtual }) => {
            if (!isVirtual && object[propertyName] !== undefined)
                result[propertyName] = object[propertyName]
        })
        embedded.embeddeds.forEach((child) => {
            if (object[child.propertyName] !== undefined)
                result[child.propertyName] = this.createEmbedded(
                    object[child.propertyName],
                    child,
                )
        })
        return result
    }
}
