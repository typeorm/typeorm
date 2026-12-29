import { Subject } from "../Subject"
import type { ObjectLiteral } from "../../common/ObjectLiteral"
import type { EntityMetadata } from "../../metadata/EntityMetadata"
import { ObjectUtils } from "../../util/ObjectUtils"

/**
 * Serializes an entity id value into a stable lookup key. Returns undefined
 * for values that must use the compareIds-compatible fallback.
 */
function serializeIdValue(
    value: unknown,
    ancestors: Set<object> = new Set(),
): string | undefined {
    if (value === null) return "null"

    switch (typeof value) {
        case "string":
            return `s:${JSON.stringify(value)}`
        case "number":
            return `n:${String(value)}`
        case "boolean":
            return `b:${value}`
        case "bigint":
            return `i:${value}`
        case "undefined":
            return "u"
        case "symbol":
        case "function":
            return undefined
        case "object": {
            if (ancestors.has(value)) return undefined
            if (Array.isArray(value)) {
                ancestors.add(value)
                try {
                    // Sparse arrays compare equal to shorter arrays under
                    // compareIds, which ignores holes, so they cannot use a
                    // key that would distinguish them from their dense form.
                    const items: string[] = []
                    for (let index = 0; index < value.length; index++) {
                        if (!(index in value)) return undefined
                        const serialized = serializeIdValue(
                            value[index],
                            ancestors,
                        )
                        if (serialized === undefined) return undefined
                        items.push(serialized)
                    }
                    return `a:[${items.join(",")}]`
                } finally {
                    ancestors.delete(value)
                }
            }
            if (value instanceof Date) {
                return `d:${value.toString()}`
            }
            const prototype = Object.getPrototypeOf(value)
            if (prototype === Object.prototype || prototype === null) {
                ancestors.add(value)
                try {
                    const keys = Object.keys(value).sort()
                    const entries: string[] = []
                    for (const key of keys) {
                        const serialized = serializeIdValue(
                            (value as ObjectLiteral)[key],
                            ancestors,
                        )
                        if (serialized === undefined) return undefined
                        entries.push(`${JSON.stringify(key)}:${serialized}`)
                    }
                    return `o:{${entries.join(",")}}`
                } finally {
                    ancestors.delete(value)
                }
            }
            return undefined
        }
    }
    return undefined
}

/**
 * Builds the lookup key for a primary column value map.
 */
function getIdKey(idMap: ObjectLiteral): string | undefined {
    const keys = Object.keys(idMap).sort()
    const entries: string[] = []
    for (const key of keys) {
        const serialized = serializeIdValue(idMap[key])
        if (serialized === undefined) return undefined
        entries.push(`${JSON.stringify(key)}:${serialized}`)
    }
    return entries.join(",")
}

/**
 * Finds all cascade operations of the given subject and cascade operations of the found cascaded subjects,
 * e.g. builds a cascade tree and creates a subjects for them.
 */
export class CascadesSubjectBuilder {
    // ---------------------------------------------------------------------
    // Properties
    // ---------------------------------------------------------------------

    protected subjectByEntity = new Map<ObjectLiteral, Subject>()

    protected subjectOrder = new Map<Subject, number>()

    protected subjectIndices = new Map<
        EntityMetadata["target"],
        {
            metadata: EntityMetadata
            byId: Map<string, Subject[]>
            unkeyed: Subject[]
        }
    >()

    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    constructor(protected allSubjects: Subject[]) {
        this.allSubjects.forEach((subject) => this.indexSubject(subject))
    }

    // ---------------------------------------------------------------------
    // Public Methods
    // ---------------------------------------------------------------------

    /**
     * Builds a cascade subjects tree and pushes them in into the given array of subjects.
     *
     * @param subject
     * @param operationType
     */
    build(
        subject: Subject,
        operationType: "save" | "remove" | "soft-remove" | "recover",
    ) {
        subject.metadata
            .extractRelationValuesFromEntity(
                subject.entity!,
                subject.metadata.relations,
            ) // todo: we can create EntityMetadata.cascadeRelations
            .forEach(([relation, relationEntity, relationEntityMetadata]) => {
                // skip undefined/null values and relations whose cascade flags
                // don't match the current operation type
                if (relationEntity === undefined || relationEntity === null)
                    return

                let shouldCascade: boolean
                switch (operationType) {
                    case "save":
                        shouldCascade =
                            relation.isCascadeInsert || relation.isCascadeUpdate
                        break
                    case "remove":
                        shouldCascade = relation.isCascadeRemove
                        break
                    case "soft-remove":
                        shouldCascade = relation.isCascadeSoftRemove
                        break
                    case "recover":
                        shouldCascade = relation.isCascadeRecover
                        break
                    default:
                        shouldCascade = false
                }

                if (!shouldCascade) return

                // if relation entity is just a relation id set (for example post.tag = 1)
                // then we don't really need to check cascades since there is no object to insert or update
                if (!ObjectUtils.isObject(relationEntity)) return

                // if we already has this entity in list of operated subjects then skip it to avoid recursion
                const alreadyExistRelationEntitySubject =
                    this.findByPersistEntityLike(
                        relationEntityMetadata.target,
                        relationEntity,
                    )
                if (alreadyExistRelationEntitySubject) {
                    if (
                        alreadyExistRelationEntitySubject.canBeInserted ===
                        false
                    )
                        alreadyExistRelationEntitySubject.canBeInserted =
                            relation.isCascadeInsert === true &&
                            operationType === "save"
                    if (
                        alreadyExistRelationEntitySubject.canBeUpdated === false
                    )
                        alreadyExistRelationEntitySubject.canBeUpdated =
                            relation.isCascadeUpdate === true &&
                            operationType === "save"
                    if (!alreadyExistRelationEntitySubject.mustBeRemoved)
                        alreadyExistRelationEntitySubject.mustBeRemoved =
                            relation.isCascadeRemove === true &&
                            operationType === "remove" &&
                            !!alreadyExistRelationEntitySubject.identifier
                    if (
                        alreadyExistRelationEntitySubject.canBeSoftRemoved ===
                        false
                    )
                        alreadyExistRelationEntitySubject.canBeSoftRemoved =
                            relation.isCascadeSoftRemove === true &&
                            operationType === "soft-remove"
                    if (
                        alreadyExistRelationEntitySubject.canBeRecovered ===
                        false
                    )
                        alreadyExistRelationEntitySubject.canBeRecovered =
                            relation.isCascadeRecover === true &&
                            operationType === "recover"
                    return
                }

                // mark subject with what we can do with it
                // and add to the array of subjects to load only if there is no same entity there already
                const relationEntitySubject = new Subject({
                    metadata: relationEntityMetadata,
                    parentSubject: subject,
                    entity: relationEntity,
                    canBeInserted:
                        relation.isCascadeInsert === true &&
                        operationType === "save",
                    canBeUpdated:
                        relation.isCascadeUpdate === true &&
                        operationType === "save",
                    canBeSoftRemoved:
                        relation.isCascadeSoftRemove === true &&
                        operationType === "soft-remove",
                    canBeRecovered:
                        relation.isCascadeRecover === true &&
                        operationType === "recover",
                })

                // only mark for removal if the subject has an identifier,
                // otherwise SubjectExecutor will throw SubjectWithoutIdentifierError
                if (
                    relation.isCascadeRemove === true &&
                    operationType === "remove" &&
                    relationEntitySubject.identifier
                ) {
                    relationEntitySubject.mustBeRemoved = true
                }

                this.allSubjects.push(relationEntitySubject)
                this.indexSubject(relationEntitySubject)

                // go recursively and find other entities we need to insert/update
                this.build(relationEntitySubject, operationType)
            })
    }

    // ---------------------------------------------------------------------
    // Protected Methods
    // ---------------------------------------------------------------------

    /**
     * Finds subject where entity like given subject's entity.
     * Comparison made by entity id.
     *
     * @param entityTarget
     * @param entity
     */
    protected findByPersistEntityLike(
        entityTarget: Function | string,
        entity: ObjectLiteral,
    ): Subject | undefined {
        const subjectWithSameEntity = this.subjectByEntity.get(entity)
        if (subjectWithSameEntity) return subjectWithSameEntity

        const targetIndex = this.subjectIndices.get(entityTarget)
        if (!targetIndex) return undefined

        const idMap = targetIndex.metadata.getEntityIdMap(entity)
        if (!idMap) return undefined

        const idKey = getIdKey(idMap)
        if (idKey === undefined) {
            // Fall back to linear search for id values that cannot be keyed
            // without changing compareIds semantics.
            return this.allSubjects.find((subject) => {
                if (!subject.entity) return false
                if (subject.entity === entity) return true
                return (
                    subject.metadata.target === entityTarget &&
                    subject.metadata.compareEntities(
                        subject.entityWithFulfilledIds!,
                        entity,
                    )
                )
            })
        }

        let match: Subject | undefined
        let matchOrder = Number.POSITIVE_INFINITY
        const consider = (subject: Subject) => {
            const order = this.subjectOrder.get(subject)!
            if (order >= matchOrder) return
            if (
                subject.metadata.compareEntities(
                    subject.entityWithFulfilledIds!,
                    entity,
                )
            ) {
                match = subject
                matchOrder = order
            }
        }

        const bucket = targetIndex.byId.get(idKey)
        bucket?.forEach(consider)
        targetIndex.unkeyed.forEach(consider)
        return match
    }

    /**
     * Adds a subject to the entity and id lookups used to resolve cascades.
     *
     * @param subject subject to add to the indexes
     */
    protected indexSubject(subject: Subject): void {
        if (!subject.entity) return

        if (!this.subjectOrder.has(subject)) {
            this.subjectOrder.set(subject, this.subjectOrder.size)
        }
        if (!this.subjectByEntity.has(subject.entity)) {
            this.subjectByEntity.set(subject.entity, subject)
        }

        const target = subject.metadata.target
        let targetIndex = this.subjectIndices.get(target)
        if (!targetIndex) {
            targetIndex = {
                metadata: subject.metadata,
                byId: new Map(),
                unkeyed: [],
            }
            this.subjectIndices.set(target, targetIndex)
        }

        const idMap = subject.metadata.getEntityIdMap(
            subject.entityWithFulfilledIds,
        )
        if (!idMap) return

        const idKey = getIdKey(idMap)
        if (idKey === undefined) {
            targetIndex.unkeyed.push(subject)
            return
        }

        let bucket = targetIndex.byId.get(idKey)
        if (!bucket) {
            bucket = []
            targetIndex.byId.set(idKey, bucket)
        }
        bucket.push(subject)
    }
}
