import type { Subject } from "./Subject"
import type { ObjectLiteral } from "../common/ObjectLiteral"
import type { QueryRunner } from "../query-runner/QueryRunner"
import type { FindManyOptions } from "../find-options/FindManyOptions"
import type { MongoRepository } from "../repository/MongoRepository"
import { OrmUtils } from "../util/OrmUtils"

/**
 * Loads database entities for all operate subjects which do not have database entity set.
 * All entities that we load database entities for are marked as updated or inserted.
 * To understand which of them really needs to be inserted or updated we need to load
 * their original representations from the database.
 */
export class SubjectDatabaseEntityLoader {
    // ---------------------------------------------------------------------
    // Constructor
    // ---------------------------------------------------------------------

    constructor(
        protected queryRunner: QueryRunner,
        protected subjects: Subject[],
    ) {}

    // ---------------------------------------------------------------------
    // Public Methods
    // ---------------------------------------------------------------------

    /**
     * Loads database entities for all subjects.
     *
     * loadAllRelations flag is used to load all relation ids of the object, no matter if they present in subject entity or not.
     * This option is used for deletion.
     *
     * @param operationType
     */
    async load(
        operationType: "save" | "remove" | "soft-remove" | "recover",
    ): Promise<void> {
        // we are grouping subjects by target to perform more optimized queries using WHERE IN operator
        // go through the groups and perform loading of database entities of each subject in the group
        const loadSubjectGroup = async (subjectGroup: {
            target: Function | string
            subjects: Subject[]
        }): Promise<void> => {
            // prepare entity ids of the subjects we need to load
            const allIds: ObjectLiteral[] = []
            const allSubjects: Subject[] = []
            subjectGroup.subjects.forEach((subject) => {
                // we don't load if subject already has a database entity loaded
                if (subject.databaseEntity || !subject.identifier) return

                allIds.push(subject.identifier)
                allSubjects.push(subject)
            })

            // if there no ids found (means all entities are new and have generated ids) - then nothing to load there
            if (!allIds.length) return

            const loadRelationPropertyPaths: string[] = []

            // for the save, soft-remove and recover operation
            // extract all property paths of the relations we need to load relation ids for
            // this is for optimization purpose - this way we don't load relation ids for entities
            // whose relations are undefined, and since they are undefined its really pointless to
            // load something for them, since undefined properties are skipped by the orm
            if (
                operationType === "save" ||
                operationType === "soft-remove" ||
                operationType === "recover"
            ) {
                subjectGroup.subjects.forEach((subject) => {
                    // gets all relation property paths that exist in the persisted entity.
                    subject.metadata.relations.forEach((relation) => {
                        const value = relation.getEntityValue(
                            subject.entityWithFulfilledIds!,
                        )
                        if (value === undefined) return

                        if (
                            loadRelationPropertyPaths.indexOf(
                                relation.propertyPath,
                            ) === -1
                        )
                            loadRelationPropertyPaths.push(
                                relation.propertyPath,
                            )
                    })
                })
            } else {
                // remove

                // for remove operation
                // we only need to load junction relation ids since only they are removed by cascades
                loadRelationPropertyPaths.push(
                    ...subjectGroup.subjects[0].metadata.manyToManyRelations.map(
                        (relation) => relation.propertyPath,
                    ),
                )
            }

            const findOptions: FindManyOptions<any> = {
                loadEagerRelations: false,
                loadRelationIds: {
                    relations: loadRelationPropertyPaths,
                    disableMixedMap: true,
                },
                // include soft-deleted entities so save, soft-remove, recover,
                // and remove can find them by PK and load their relation IDs
                withDeleted: true,
            }

            // load database entities for all given ids
            let entities: any[]
            if (this.queryRunner.dataSource.driver.options.type === "mongodb") {
                const mongoRepo =
                    this.queryRunner.manager.getRepository<ObjectLiteral>(
                        subjectGroup.target,
                    ) as MongoRepository<ObjectLiteral>
                entities = await mongoRepo.findByIds(allIds, findOptions)
            } else {
                entities = await this.queryRunner.manager
                    .getRepository<ObjectLiteral>(subjectGroup.target)
                    .createQueryBuilder()
                    .setFindOptions(findOptions)
                    .whereInIds(allIds)
                    .getMany()
            }

            // Now when we have entities we need to find subject of each entity
            // and insert that entity into database entity of the found subjects.
            // A single entity can be applied to many subjects as there might be duplicates.
            // This will likely result in the same row being updated multiple times during a transaction.
            entities.forEach((entity) => {
                const entityId = allSubjects[0].metadata.getEntityIdMap(entity)
                allSubjects.forEach((subject) => {
                    if (subject.databaseEntity) return
                    if (OrmUtils.compareIds(subject.identifier, entityId))
                        subject.databaseEntity = entity
                })
            })

            // this way we tell what subjects we tried to load database entities of
            for (const subject of allSubjects) {
                subject.databaseEntityLoaded = true
            }

            if (
                operationType !== "remove" &&
                this.queryRunner.dataSource.driver.options.type !== "mongodb"
            )
                await this.loadSoftDeletedRelatedIds(
                    allSubjects,
                    loadRelationPropertyPaths,
                )
        }

        const subjectGroups = this.groupByEntityTargets()

        // Avoid concurrent queries on the same pg client; see #12238.
        // CockroachDB uses the pg package over a single connection too.
        const driverType = this.queryRunner.dataSource.options.type
        if (driverType === "postgres" || driverType === "cockroachdb") {
            for (const subjectGroup of subjectGroups) {
                await loadSubjectGroup(subjectGroup)
            }
        } else {
            await Promise.all(subjectGroups.map(loadSubjectGroup))
        }
    }

    // ---------------------------------------------------------------------
    // Protected Methods
    // ---------------------------------------------------------------------

    /**
     * Finds which of the many-to-many related entities loaded with the database entities are soft-deleted
     * and stores their ids in the subjects. The relation ids are loaded with soft-deleted entities included,
     * so that the junction rows that already exist are not inserted again, but the persistence
     * must not remove the rows the caller could not see. Skipped for targets without a delete date column.
     *
     * @param subjects
     * @param relationPropertyPaths
     */
    protected async loadSoftDeletedRelatedIds(
        subjects: Subject[],
        relationPropertyPaths: string[],
    ): Promise<void> {
        for (const propertyPath of relationPropertyPaths) {
            const relation = subjects[0].metadata.manyToManyRelations.find(
                (relation) =>
                    relation.propertyPath === propertyPath &&
                    relation.persistenceEnabled !== false,
            )
            const inverseMetadata = relation?.inverseEntityMetadata
            if (!relation || !inverseMetadata?.deleteDateColumn) continue

            const relatedIds: ObjectLiteral[] = []
            for (const subject of subjects) {
                if (!subject.databaseEntity) continue
                const value = relation.getEntityValue(subject.databaseEntity)
                if (!Array.isArray(value)) continue
                for (const relatedId of value) {
                    const id = inverseMetadata.getEntityIdMap(relatedId)
                    if (
                        id &&
                        !relatedIds.some((other) =>
                            OrmUtils.compareIds(other, id),
                        )
                    )
                        relatedIds.push(id)
                }
            }
            if (!relatedIds.length) continue

            const alias = "relatedEntity"
            const softDeleted = await this.queryRunner.manager
                .getRepository<ObjectLiteral>(inverseMetadata.target)
                .createQueryBuilder(alias)
                .select(
                    inverseMetadata.primaryColumns.map(
                        (column) => `${alias}.${column.propertyPath}`,
                    ),
                )
                .withDeleted()
                .whereInIds(relatedIds)
                .andWhere(
                    `${alias}.${inverseMetadata.deleteDateColumn.propertyPath} IS NOT NULL`,
                )
                .getMany()
            if (!softDeleted.length) continue

            const softDeletedIds = softDeleted.map((entity) =>
                inverseMetadata.getEntityIdMap(entity),
            ) as ObjectLiteral[]
            for (const subject of subjects) {
                if (!subject.databaseEntity) continue
                const value = relation.getEntityValue(subject.databaseEntity)
                if (!Array.isArray(value)) continue
                subject.softDeletedRelatedIds[propertyPath] =
                    softDeletedIds.filter((softDeletedId) =>
                        value.some((relatedId: ObjectLiteral) =>
                            OrmUtils.compareIds(
                                inverseMetadata.getEntityIdMap(relatedId),
                                softDeletedId,
                            ),
                        ),
                    )
            }
        }
    }

    /**
     * Groups given Subject objects into groups separated by entity targets.
     */
    protected groupByEntityTargets(): {
        target: Function | string
        subjects: Subject[]
    }[] {
        return this.subjects.reduce(
            (groups, operatedEntity) => {
                let group = groups.find(
                    (group) => group.target === operatedEntity.metadata.target,
                )
                if (!group) {
                    group = {
                        target: operatedEntity.metadata.target,
                        subjects: [],
                    }
                    groups.push(group)
                }
                group.subjects.push(operatedEntity)
                return groups
            },
            [] as { target: Function | string; subjects: Subject[] }[],
        )
    }
}
