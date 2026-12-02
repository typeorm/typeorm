import type { EntityTarget } from "../common/EntityTarget"
import type { ObjectLiteral } from "../common/ObjectLiteral"
import type { DataSource } from "../data-source/DataSource"
import { CannotDetermineEntityError } from "../error/CannotDetermineEntityError"
import { MustBeEntityError } from "../error/MustBeEntityError"
import { QueryRunnerProviderAlreadyReleasedError } from "../error/QueryRunnerProviderAlreadyReleasedError"
import { TypeORMError } from "../error/TypeORMError"
import type { ColumnMetadata } from "../metadata/ColumnMetadata"
import type { QueryRunner } from "../query-runner/QueryRunner"
import type { RemoveOptions } from "../repository/RemoveOptions"
import type { SaveOptions } from "../repository/SaveOptions"
import { InstanceChecker } from "../util/InstanceChecker"
import { OrmUtils } from "../util/OrmUtils"
import { Subject } from "./Subject"
import { SubjectDatabaseEntityLoader } from "./SubjectDatabaseEntityLoader"
import { SubjectExecutor } from "./SubjectExecutor"
import { SubjectTopologicalSorter } from "./SubjectTopologicalSorter"
import { CascadesSubjectBuilder } from "./subject-builder/CascadesSubjectBuilder"
import { ManyToManySubjectBuilder } from "./subject-builder/ManyToManySubjectBuilder"
import { OneToManySubjectBuilder } from "./subject-builder/OneToManySubjectBuilder"
import { OneToOneInverseSideSubjectBuilder } from "./subject-builder/OneToOneInverseSideSubjectBuilder"

interface StagedOperation {
    mode: "save" | "remove"
    target?: Function | string
}

/**
 * Stages entity persistence and removal operations in memory and executes them
 * together in a single transaction when {@link flush} is called.
 */
export class UnitOfWork {
    protected stagedOperations = new Map<ObjectLiteral, StagedOperation>()
    protected isFlushing = false

    constructor(
        protected dataSource: DataSource,
        protected queryRunner?: QueryRunner,
    ) {}

    /**
     * Stages an entity or array of entities to be inserted or updated on {@link flush}.
     * If an entity was previously staged for removal, it is moved to persistence.
     *
     * @param entity Entity or entities to persist
     * @returns this UnitOfWork instance for chaining
     */
    persist<Entity extends ObjectLiteral>(entity: Entity | Entity[]): this

    /**
     * Stages an entity or array of entities of the given target to be inserted or updated on {@link flush}.
     *
     * @param target Entity target (class, EntitySchema, or name)
     * @param entity Entity or entities to persist
     * @returns this UnitOfWork instance for chaining
     */
    persist<Entity extends ObjectLiteral>(
        target: EntityTarget<Entity>,
        entity: Entity | Entity[],
    ): this

    persist<Entity extends ObjectLiteral>(
        targetOrEntity: EntityTarget<Entity> | Entity | Entity[],
        maybeEntity?: Entity | Entity[],
    ): this {
        return this.stage(
            "save",
            arguments.length > 1,
            targetOrEntity,
            maybeEntity,
        )
    }

    /**
     * Stages an entity or array of entities to be removed on {@link flush}.
     * If an entity was previously staged for persistence, it is moved to removal.
     *
     * @param entity Entity or entities to remove
     * @returns this UnitOfWork instance for chaining
     */
    remove<Entity extends ObjectLiteral>(entity: Entity | Entity[]): this

    /**
     * Stages an entity or array of entities of the given target to be removed on {@link flush}.
     *
     * @param target Entity target (class, EntitySchema, or name)
     * @param entity Entity or entities to remove
     * @returns this UnitOfWork instance for chaining
     */
    remove<Entity extends ObjectLiteral>(
        target: EntityTarget<Entity>,
        entity: Entity | Entity[],
    ): this

    remove<Entity extends ObjectLiteral>(
        targetOrEntity: EntityTarget<Entity> | Entity | Entity[],
        maybeEntity?: Entity | Entity[],
    ): this {
        return this.stage(
            "remove",
            arguments.length > 1,
            targetOrEntity,
            maybeEntity,
        )
    }

    /**
     * Discards all staged persistence and removal operations without writing to the database.
     */
    clear(): void {
        this.stagedOperations.clear()
    }

    /**
     * Executes all staged operations in a single transaction.
     * Only operations from the flushed snapshot are cleared after a successful flush.
     *
     * @param options Persistence options (chunk, transaction, listeners, data)
     */
    async flush(options?: SaveOptions & RemoveOptions): Promise<void> {
        if (this.isFlushing) {
            throw new TypeORMError("UnitOfWork is already flushing.")
        }

        if (this.stagedOperations.size === 0) {
            return
        }

        if (this.queryRunner?.isReleased) {
            throw new QueryRunnerProviderAlreadyReleasedError()
        }

        this.isFlushing = true

        // Ensure all properties of lazily loaded relations are resolved.
        await Promise.resolve()

        const snapshot = Array.from(this.stagedOperations.entries())
        const queryRunner =
            this.queryRunner ?? this.dataSource.createQueryRunner()

        const oldQueryRunnerData = queryRunner.data
        if (options?.data) {
            queryRunner.data = options.data
        }

        const primaryKeySnapshots = new Map<
            ObjectLiteral,
            { column: ColumnMetadata; value: unknown }[]
        >()

        try {
            const subjects = await this.buildSubjects(queryRunner, snapshot)

            for (const subject of subjects) {
                if (
                    subject.entity &&
                    !primaryKeySnapshots.has(subject.entity)
                ) {
                    primaryKeySnapshots.set(
                        subject.entity,
                        subject.metadata.primaryColumns.map((column) => ({
                            column,
                            value: column.getEntityValue(subject.entity!),
                        })),
                    )
                }
            }

            const chunkSize = options?.chunk ?? 0
            const executors = this.buildExecutors(
                queryRunner,
                subjects,
                chunkSize,
                options,
            )

            const executorsWithOperations = executors.filter(
                (executor) => executor.hasExecutableOperations,
            )

            if (executorsWithOperations.length === 0) {
                this.clearSnapshot(snapshot)
                return
            }

            let isTransactionStartedByUs = false
            try {
                if (!queryRunner.isTransactionActive) {
                    if (
                        this.dataSource.driver.transactionSupport !== "none" &&
                        options?.transaction !== false
                    ) {
                        isTransactionStartedByUs = true
                        await queryRunner.startTransaction()
                    }
                }

                for (const executor of executorsWithOperations) {
                    await executor.execute()
                }

                if (isTransactionStartedByUs) {
                    await queryRunner.commitTransaction()
                }

                this.clearSnapshot(snapshot)
            } catch (error) {
                if (isTransactionStartedByUs) {
                    try {
                        await queryRunner.rollbackTransaction()
                    } catch {
                        // Preserve the original error.
                    }

                    // Restore primary keys mutated by SubjectExecutor before rollback so retries
                    // do not treat rolled-back inserts as updates or fail deletes.
                    for (const [entity, columns] of primaryKeySnapshots) {
                        for (const { column, value } of columns) {
                            column.setEntityValue(entity, value)
                        }
                    }
                }

                throw error
            }
        } finally {
            this.isFlushing = false
            queryRunner.data = oldQueryRunnerData

            if (!this.queryRunner) {
                await queryRunner.release()
            }
        }
    }

    protected stage<Entity extends ObjectLiteral>(
        mode: "save" | "remove",
        hasTargetArg: boolean,
        targetOrEntity: EntityTarget<Entity> | Entity | Entity[],
        maybeEntity?: Entity | Entity[],
    ): this {
        let target =
            hasTargetArg &&
            (typeof targetOrEntity === "function" ||
                InstanceChecker.isEntitySchema(targetOrEntity) ||
                typeof targetOrEntity === "string")
                ? (targetOrEntity as Function | string)
                : undefined

        const entity = target
            ? (maybeEntity as Entity | Entity[])
            : (targetOrEntity as Entity | Entity[])

        if (InstanceChecker.isEntitySchema(target)) {
            target = target.options.name
        }

        const entities = Array.isArray(entity) ? entity : [entity]
        for (const item of entities) {
            if (!item || typeof item !== "object") {
                throw new MustBeEntityError(mode, item)
            }
            this.stagedOperations.set(item, { mode, target })
        }
        return this
    }

    protected clearSnapshot(
        snapshot: [ObjectLiteral, StagedOperation][],
    ): void {
        for (const [entity, op] of snapshot) {
            if (this.stagedOperations.get(entity) === op) {
                this.stagedOperations.delete(entity)
            }
        }
    }

    protected async buildSubjects(
        queryRunner: QueryRunner,
        snapshot: [ObjectLiteral, StagedOperation][],
    ): Promise<Subject[]> {
        const saveSubjects: Subject[] = []
        const removeSubjects: Subject[] = []

        for (const [entity, { mode, target }] of snapshot) {
            const entityTarget = target ?? entity.constructor
            if (entityTarget === Object) {
                throw new CannotDetermineEntityError(mode)
            }

            const metadata = this.dataSource
                .getMetadata(entityTarget)
                .findInheritanceMetadata(entity)

            if (mode === "save") {
                saveSubjects.push(
                    new Subject({
                        metadata,
                        entity,
                        canBeInserted: true,
                        canBeUpdated: true,
                    }),
                )
            } else {
                removeSubjects.push(
                    new Subject({
                        metadata,
                        entity,
                        mustBeRemoved: true,
                    }),
                )
            }
        }

        const subjects: Subject[] = [...saveSubjects, ...removeSubjects]

        const cascadesSubjectBuilder = new CascadesSubjectBuilder(subjects)
        saveSubjects.forEach((subject) => {
            cascadesSubjectBuilder.build(subject, "save")
        })
        removeSubjects.forEach((subject) => {
            cascadesSubjectBuilder.build(subject, "remove")
        })

        // Any subject marked for removal must use the remove loader so many-to-many
        // junction IDs are loaded even if a save cascade also touched it.
        const subjectsForSave = subjects.filter(
            (subject) =>
                (subject.canBeInserted || subject.canBeUpdated) &&
                !subject.mustBeRemoved,
        )
        const subjectsForRemove = subjects.filter(
            (subject) => subject.mustBeRemoved,
        )

        if (subjectsForSave.length > 0) {
            await new SubjectDatabaseEntityLoader(
                queryRunner,
                subjectsForSave,
            ).load("save")
        }
        if (subjectsForRemove.length > 0) {
            await new SubjectDatabaseEntityLoader(
                queryRunner,
                subjectsForRemove,
            ).load("remove")
        }

        if (subjectsForSave.length > 0) {
            const initialSaveCount = subjectsForSave.length
            new OneToManySubjectBuilder(subjectsForSave).build()
            new OneToOneInverseSideSubjectBuilder(subjectsForSave).build()
            new ManyToManySubjectBuilder(subjectsForSave).build()

            for (let i = initialSaveCount; i < subjectsForSave.length; i++) {
                subjects.push(subjectsForSave[i])
            }
        }

        subjects.forEach((subject) => {
            if (subject.mustBeRemoved) {
                new ManyToManySubjectBuilder(subjects).buildForAllRemoval(
                    subject,
                )
            }
        })

        return subjects
    }

    protected buildExecutors(
        queryRunner: QueryRunner,
        subjects: Subject[],
        chunkSize: number,
        options?: SaveOptions & RemoveOptions,
    ): SubjectExecutor[] {
        if (chunkSize <= 0 || subjects.length <= chunkSize) {
            return [new SubjectExecutor(queryRunner, subjects, options)]
        }

        // Sort the full subject graph before chunking so cascades are deduplicated
        // and parent/child FK ordering is preserved across chunks.
        const insertCandidates = subjects.filter(
            (subject) => subject.canBeInserted && !subject.mustBeRemoved,
        )
        const sortedInserts = new SubjectTopologicalSorter(
            insertCandidates,
        ).sort("insert")

        const removeCandidates = subjects.filter(
            (subject) => subject.mustBeRemoved,
        )
        const sortedRemoves = new SubjectTopologicalSorter(
            removeCandidates,
        ).sort("delete")

        const handled = new Set<Subject>([...sortedInserts, ...sortedRemoves])
        const remainingSubjects = subjects.filter(
            (subject) => !handled.has(subject),
        )

        const orderedSubjects = [
            ...sortedInserts,
            ...remainingSubjects,
            ...sortedRemoves,
        ]

        return OrmUtils.chunk(orderedSubjects, chunkSize).map(
            (chunk) => new SubjectExecutor(queryRunner, chunk, options),
        )
    }
}
