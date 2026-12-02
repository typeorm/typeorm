import type { ObjectLiteral } from "../common/ObjectLiteral"
import type { DataSource } from "../data-source/DataSource"
import { CannotDetermineEntityError } from "../error/CannotDetermineEntityError"
import { MustBeEntityError } from "../error/MustBeEntityError"
import { QueryRunnerProviderAlreadyReleasedError } from "../error/QueryRunnerProviderAlreadyReleasedError"
import type { QueryRunner } from "../query-runner/QueryRunner"
import type { RemoveOptions } from "../repository/RemoveOptions"
import type { SaveOptions } from "../repository/SaveOptions"
import { OrmUtils } from "../util/OrmUtils"
import { Subject } from "./Subject"
import { SubjectDatabaseEntityLoader } from "./SubjectDatabaseEntityLoader"
import { SubjectExecutor } from "./SubjectExecutor"
import { CascadesSubjectBuilder } from "./subject-builder/CascadesSubjectBuilder"
import { ManyToManySubjectBuilder } from "./subject-builder/ManyToManySubjectBuilder"
import { OneToManySubjectBuilder } from "./subject-builder/OneToManySubjectBuilder"
import { OneToOneInverseSideSubjectBuilder } from "./subject-builder/OneToOneInverseSideSubjectBuilder"

/**
 * Stages entity persistence and removal operations in memory and executes them
 * together in a single transaction when {@link flush} is called.
 */
export class UnitOfWork {
    protected persistedEntities = new Set<ObjectLiteral>()
    protected removedEntities = new Set<ObjectLiteral>()

    constructor(
        protected dataSource: DataSource,
        protected queryRunner?: QueryRunner,
    ) {}

    /**
     * Stages an entity or array of entities to be inserted or updated on {@link flush}.
     * If an entity was previously staged for removal, it is moved to persistence.
     *
     * @param entity
     * @returns this UnitOfWork instance for chaining
     */
    persist<Entity extends ObjectLiteral>(entity: Entity | Entity[]): this {
        const entities = Array.isArray(entity) ? entity : [entity]
        for (const item of entities) {
            if (!item || typeof item !== "object") {
                throw new MustBeEntityError("save", item)
            }
            this.removedEntities.delete(item)
            this.persistedEntities.add(item)
        }
        return this
    }

    /**
     * Stages an entity or array of entities to be removed on {@link flush}.
     * If an entity was previously staged for persistence, it is moved to removal.
     *
     * @param entity
     * @returns this UnitOfWork instance for chaining
     */
    remove<Entity extends ObjectLiteral>(entity: Entity | Entity[]): this {
        const entities = Array.isArray(entity) ? entity : [entity]
        for (const item of entities) {
            if (!item || typeof item !== "object") {
                throw new MustBeEntityError("remove", item)
            }
            this.persistedEntities.delete(item)
            this.removedEntities.add(item)
        }
        return this
    }

    /**
     * Discards all staged persistence and removal operations without writing to the database.
     */
    clear(): void {
        this.persistedEntities.clear()
        this.removedEntities.clear()
    }

    /**
     * Executes all staged operations in a single transaction.
     * Pending operations are only cleared after the flush succeeds.
     *
     * @param options
     */
    async flush(options?: SaveOptions & RemoveOptions): Promise<void> {
        if (
            this.persistedEntities.size === 0 &&
            this.removedEntities.size === 0
        ) {
            return
        }

        if (this.queryRunner?.isReleased) {
            throw new QueryRunnerProviderAlreadyReleasedError()
        }

        // Ensure all properties of lazily loaded relations are resolved.
        await Promise.resolve()

        const persisted = Array.from(this.persistedEntities)
        const removed = Array.from(this.removedEntities)

        const queryRunner =
            this.queryRunner ?? this.dataSource.createQueryRunner()

        const oldQueryRunnerData = queryRunner.data
        if (options?.data) {
            queryRunner.data = options.data
        }

        try {
            const chunkSize = options?.chunk ?? 0
            const executors = await this.buildExecutors(
                queryRunner,
                persisted,
                removed,
                chunkSize,
                options,
            )

            const executorsWithOperations = executors.filter(
                (executor) => executor.hasExecutableOperations,
            )

            if (executorsWithOperations.length === 0) {
                this.clear()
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

                this.clear()
            } catch (error) {
                if (isTransactionStartedByUs) {
                    try {
                        await queryRunner.rollbackTransaction()
                    } catch {
                        // Preserve the original error.
                    }
                }
                throw error
            }
        } finally {
            queryRunner.data = oldQueryRunnerData

            if (!this.queryRunner) {
                await queryRunner.release()
            }
        }
    }

    protected async buildExecutors(
        queryRunner: QueryRunner,
        persisted: ObjectLiteral[],
        removed: ObjectLiteral[],
        chunkSize: number,
        options?: SaveOptions & RemoveOptions,
    ): Promise<SubjectExecutor[]> {
        if (chunkSize <= 0) {
            return [
                await this.buildExecutor(
                    queryRunner,
                    persisted,
                    removed,
                    options,
                ),
            ]
        }

        const saveChunks =
            persisted.length > 0 ? OrmUtils.chunk(persisted, chunkSize) : []
        const removeChunks =
            removed.length > 0 ? OrmUtils.chunk(removed, chunkSize) : []

        const batches: { save: ObjectLiteral[]; remove: ObjectLiteral[] }[] = []
        const maxChunks = Math.max(saveChunks.length, removeChunks.length)
        for (let i = 0; i < maxChunks; i++) {
            batches.push({
                save: saveChunks[i] ?? [],
                remove: removeChunks[i] ?? [],
            })
        }

        const driverType = this.dataSource.options.type
        if (driverType === "postgres" || driverType === "cockroachdb") {
            const executors: SubjectExecutor[] = []
            for (const batch of batches) {
                executors.push(
                    await this.buildExecutor(
                        queryRunner,
                        batch.save,
                        batch.remove,
                        options,
                    ),
                )
            }
            return executors
        }

        return Promise.all(
            batches.map((batch) =>
                this.buildExecutor(
                    queryRunner,
                    batch.save,
                    batch.remove,
                    options,
                ),
            ),
        )
    }

    protected async buildExecutor(
        queryRunner: QueryRunner,
        saveEntities: ObjectLiteral[],
        removeEntities: ObjectLiteral[],
        options?: SaveOptions & RemoveOptions,
    ): Promise<SubjectExecutor> {
        const saveSubjects: Subject[] = saveEntities.map((entity) => {
            if (entity.constructor === Object) {
                throw new CannotDetermineEntityError("save")
            }
            const metadata = this.dataSource
                .getMetadata(entity.constructor)
                .findInheritanceMetadata(entity)

            return new Subject({
                metadata,
                entity,
                canBeInserted: true,
                canBeUpdated: true,
            })
        })

        const removeSubjects: Subject[] = removeEntities.map((entity) => {
            if (entity.constructor === Object) {
                throw new CannotDetermineEntityError("remove")
            }
            const metadata = this.dataSource
                .getMetadata(entity.constructor)
                .findInheritanceMetadata(entity)

            return new Subject({
                metadata,
                entity,
                mustBeRemoved: true,
            })
        })

        const subjects: Subject[] = [...saveSubjects, ...removeSubjects]

        const cascadesSubjectBuilder = new CascadesSubjectBuilder(subjects)
        saveSubjects.forEach((subject) => {
            cascadesSubjectBuilder.build(subject, "save")
        })
        removeSubjects.forEach((subject) => {
            cascadesSubjectBuilder.build(subject, "remove")
        })

        const subjectsForSave = subjects.filter(
            (subject) => subject.canBeInserted || subject.canBeUpdated,
        )
        const subjectsForRemove = subjects.filter(
            (subject) =>
                subject.mustBeRemoved &&
                !subject.canBeInserted &&
                !subject.canBeUpdated,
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

        return new SubjectExecutor(queryRunner, subjects, options)
    }
}
