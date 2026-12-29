/**
 * Alias of the column that holds the delete date of the related entity
 * in the raw results of a many-to-many relation id query.
 */
export const SOFT_DELETED_RELATION_ID_ALIAS = "typeorm_related_delete_date"

/**
 * Id maps of many-to-many related entities that are soft-deleted.
 * It is a set, not a property, so the id maps handed to the caller stay untouched.
 */
const softDeletedRelationIds = new WeakSet<object>()

/**
 * Marks the given id map of a many-to-many related entity as soft-deleted.
 * Does nothing when the id is not an object (relation ids loaded as plain values).
 *
 * @param relationId
 */
export function markSoftDeletedRelationId(relationId: unknown): void {
    if (typeof relationId === "object" && relationId !== null)
        softDeletedRelationIds.add(relationId)
}

/**
 * Tells if the given id map of a many-to-many related entity was loaded as soft-deleted.
 *
 * @param relationId
 */
export function isSoftDeletedRelationId(relationId: unknown): boolean {
    return softDeletedRelationIds.has(relationId as object)
}
