import type { DataSource } from "../data-source/DataSource"
import type { ObjectLiteral } from "../common/ObjectLiteral"
import type { QueryRunner } from "../query-runner/QueryRunner"
import type { RelationMetadata } from "../metadata/RelationMetadata"
import { DriverUtils } from "../driver/DriverUtils"
import { FindOptionsUtils } from "../find-options/FindOptionsUtils"
import type { SelectQueryBuilder } from "./SelectQueryBuilder"

/**
 * Loads relation data for entities and provides lazy-load wrappers
 * via getters/setters.
 */
export class RelationLoader {
    // Share one property wrapper across lazy relations in the same embed.
    private readonly lazyEmbeddedProperties = new WeakMap<
        ObjectLiteral,
        Map<string, Map<RelationMetadata, (entity: ObjectLiteral) => void>>
    >()

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(private dataSource: DataSource) {}

    // -------------------------------------------------------------------------
    // Public Methods
    // -------------------------------------------------------------------------

    /**
     * Loads relation data for the given entity and its relation.
     *
     * @param relation
     * @param entityOrEntities
     * @param queryRunner
     * @param queryBuilder
     * @param loadEagerRelations
     */
    load(
        relation: RelationMetadata,
        entityOrEntities: ObjectLiteral | ObjectLiteral[],
        queryRunner?: QueryRunner,
        queryBuilder?: SelectQueryBuilder<any>,
        loadEagerRelations?: boolean,
    ): Promise<any[]> {
        // todo: check all places where it uses non array
        if (queryRunner?.isReleased) queryRunner = undefined // get new one if already closed
        if (relation.isManyToOne || relation.isOneToOneOwner) {
            return this.loadManyToOneOrOneToOneOwner(
                relation,
                entityOrEntities,
                queryRunner,
                queryBuilder,
                loadEagerRelations,
            )
        } else if (relation.isOneToMany || relation.isOneToOneNotOwner) {
            return this.loadOneToManyOrOneToOneNotOwner(
                relation,
                entityOrEntities,
                queryRunner,
                queryBuilder,
                loadEagerRelations,
            )
        } else if (relation.isManyToManyOwner) {
            return this.loadManyToManyOwner(
                relation,
                entityOrEntities,
                queryRunner,
                queryBuilder,
                loadEagerRelations,
            )
        } else {
            // many-to-many non owner
            return this.loadManyToManyNotOwner(
                relation,
                entityOrEntities,
                queryRunner,
                queryBuilder,
                loadEagerRelations,
            )
        }
    }

    /**
     * Loads data for many-to-one and one-to-one owner relations.
     *
     * (ow) post.category<=>category.post
     * loaded: category from post
     *
     * @example
     * SELECT category.id AS category_id, category.name AS category_name FROM category category
     *     INNER JOIN post Post ON Post.category=category.id WHERE Post.id=1
     *
     * @param relation
     * @param entityOrEntities
     * @param queryRunner
     * @param queryBuilder
     * @param loadEagerRelations
     */
    loadManyToOneOrOneToOneOwner(
        relation: RelationMetadata,
        entityOrEntities: ObjectLiteral | ObjectLiteral[],
        queryRunner?: QueryRunner,
        queryBuilder?: SelectQueryBuilder<any>,
        loadEagerRelations?: boolean,
    ): Promise<any> {
        const entities = Array.isArray(entityOrEntities)
            ? entityOrEntities
            : [entityOrEntities]

        const qb =
            queryBuilder ??
            this.dataSource
                .createQueryBuilder(queryRunner)
                .select(relation.propertyName)
                .from(relation.type, relation.propertyName)

        const mainAlias = qb.expressionMap.mainAlias!.name

        // For self-referencing relations the entity name already exists
        // as an alias, so we need to generate a unique join alias name.
        const baseName = relation.entityMetadata.name
        let joinAliasName = DriverUtils.buildAlias(
            this.dataSource.driver,
            { shorten: true },
            baseName,
        )
        let suffix = 1
        while (
            qb.expressionMap.aliases.some(({ name }) => name === joinAliasName)
        ) {
            joinAliasName = DriverUtils.buildAlias(
                this.dataSource.driver,
                { shorten: true },
                baseName,
                String(suffix++),
            )
        }

        const columns = relation.entityMetadata.primaryColumns
        const joinColumns = relation.isOwning
            ? relation.joinColumns
            : relation.inverseRelation!.joinColumns
        const conditions = joinColumns
            .map((joinColumn) => {
                return `${joinAliasName}.${
                    joinColumn.propertyPath
                } = ${mainAlias}.${joinColumn.referencedColumn!.propertyName}`
            })
            .join(" AND ")

        qb.innerJoin(
            relation.entityMetadata.target as Function,
            joinAliasName,
            conditions,
        )

        if (columns.length === 1) {
            qb.where(
                `${joinAliasName}.${columns[0].propertyPath} IN (:...${
                    joinAliasName + "_" + columns[0].propertyName
                })`,
            )
            qb.setParameter(
                joinAliasName + "_" + columns[0].propertyName,
                entities.map((entity) =>
                    columns[0].getEntityValue(entity, true),
                ),
            )
        } else {
            const condition = entities
                .map((entity, entityIndex) => {
                    return columns
                        .map((column, columnIndex) => {
                            const paramName =
                                joinAliasName +
                                "_entity_" +
                                entityIndex +
                                "_" +
                                columnIndex
                            qb.setParameter(
                                paramName,
                                column.getEntityValue(entity, true),
                            )
                            return (
                                joinAliasName +
                                "." +
                                column.propertyPath +
                                " = :" +
                                paramName
                            )
                        })
                        .join(" AND ")
                })
                .map((condition) => "(" + condition + ")")
                .join(" OR ")
            qb.where(condition)
        }

        this.applyEagerRelations(qb, loadEagerRelations)

        return qb.getMany()
    }

    /**
     * Loads data for one-to-many and one-to-one not owner relations.
     *
     * SELECT post
     * FROM post post
     * WHERE post.[joinColumn.name] = entity[joinColumn.referencedColumn]
     *
     * @param relation
     * @param entityOrEntities
     * @param queryRunner
     * @param queryBuilder
     * @param loadEagerRelations
     */
    loadOneToManyOrOneToOneNotOwner(
        relation: RelationMetadata,
        entityOrEntities: ObjectLiteral | ObjectLiteral[],
        queryRunner?: QueryRunner,
        queryBuilder?: SelectQueryBuilder<any>,
        loadEagerRelations?: boolean,
    ): Promise<any> {
        const entities = Array.isArray(entityOrEntities)
            ? entityOrEntities
            : [entityOrEntities]
        const columns = relation.inverseRelation!.joinColumns
        const qb =
            queryBuilder ??
            this.dataSource
                .createQueryBuilder(queryRunner)
                .select(relation.propertyName)
                .from(
                    relation.inverseRelation!.entityMetadata.target,
                    relation.propertyName,
                )

        const aliasName = qb.expressionMap.mainAlias!.name

        if (columns.length === 1) {
            qb.where(
                `${aliasName}.${columns[0].propertyPath} IN (:...${
                    aliasName + "_" + columns[0].propertyName
                })`,
            )
            qb.setParameter(
                aliasName + "_" + columns[0].propertyName,
                entities.map((entity) =>
                    columns[0].referencedColumn!.getEntityValue(entity, true),
                ),
            )
        } else {
            const condition = entities
                .map((entity, entityIndex) => {
                    return columns
                        .map((column, columnIndex) => {
                            const paramName =
                                aliasName +
                                "_entity_" +
                                entityIndex +
                                "_" +
                                columnIndex
                            qb.setParameter(
                                paramName,
                                column.referencedColumn!.getEntityValue(
                                    entity,
                                    true,
                                ),
                            )
                            return (
                                aliasName +
                                "." +
                                column.propertyPath +
                                " = :" +
                                paramName
                            )
                        })
                        .join(" AND ")
                })
                .map((condition) => "(" + condition + ")")
                .join(" OR ")
            qb.where(condition)
        }

        this.applyEagerRelations(qb, loadEagerRelations)

        return qb.getMany()
    }

    /**
     * Loads data for many-to-many owner relations.
     *
     * SELECT category
     * FROM category category
     * INNER JOIN post_categories post_categories
     * ON post_categories.postId = :postId
     * AND post_categories.categoryId = category.id
     *
     * @param relation
     * @param entityOrEntities
     * @param queryRunner
     * @param queryBuilder
     * @param loadEagerRelations
     */
    loadManyToManyOwner(
        relation: RelationMetadata,
        entityOrEntities: ObjectLiteral | ObjectLiteral[],
        queryRunner?: QueryRunner,
        queryBuilder?: SelectQueryBuilder<any>,
        loadEagerRelations?: boolean,
    ): Promise<any> {
        const entities = Array.isArray(entityOrEntities)
            ? entityOrEntities
            : [entityOrEntities]
        const parameters = relation.joinColumns.reduce(
            (parameters, joinColumn) => {
                parameters[joinColumn.propertyName] = entities.map((entity) =>
                    joinColumn.referencedColumn!.getEntityValue(entity, true),
                )
                return parameters
            },
            {} as ObjectLiteral,
        )

        const qb =
            queryBuilder ??
            this.dataSource
                .createQueryBuilder(queryRunner)
                .select(relation.propertyName)
                .from(relation.type, relation.propertyName)

        const mainAlias = qb.expressionMap.mainAlias!.name
        const joinAlias = relation.junctionEntityMetadata!.tableName
        const joinColumnConditions = relation.joinColumns.map((joinColumn) => {
            return `${joinAlias}.${joinColumn.propertyName} IN (:...${joinColumn.propertyName})`
        })
        const inverseJoinColumnConditions = relation.inverseJoinColumns.map(
            (inverseJoinColumn) => {
                return `${joinAlias}.${
                    inverseJoinColumn.propertyName
                }=${mainAlias}.${
                    inverseJoinColumn.referencedColumn!.propertyName
                }`
            },
        )

        qb.innerJoin(
            joinAlias,
            joinAlias,
            [...joinColumnConditions, ...inverseJoinColumnConditions].join(
                " AND ",
            ),
        ).setParameters(parameters)

        this.applyEagerRelations(qb, loadEagerRelations)

        return qb.getMany()
    }

    /**
     * Loads data for many-to-many not owner relations.
     *
     * SELECT post
     * FROM post post
     * INNER JOIN post_categories post_categories
     * ON post_categories.postId = post.id
     * AND post_categories.categoryId = post_categories.categoryId
     *
     * @param relation
     * @param entityOrEntities
     * @param queryRunner
     * @param queryBuilder
     * @param loadEagerRelations
     */
    loadManyToManyNotOwner(
        relation: RelationMetadata,
        entityOrEntities: ObjectLiteral | ObjectLiteral[],
        queryRunner?: QueryRunner,
        queryBuilder?: SelectQueryBuilder<any>,
        loadEagerRelations?: boolean,
    ): Promise<any> {
        const entities = Array.isArray(entityOrEntities)
            ? entityOrEntities
            : [entityOrEntities]

        const qb =
            queryBuilder ??
            this.dataSource
                .createQueryBuilder(queryRunner)
                .select(relation.propertyName)
                .from(relation.type, relation.propertyName)

        const mainAlias = qb.expressionMap.mainAlias!.name
        const joinAlias = relation.junctionEntityMetadata!.tableName
        const joinColumnConditions = relation.inverseRelation!.joinColumns.map(
            (joinColumn) => {
                return `${joinAlias}.${
                    joinColumn.propertyName
                } = ${mainAlias}.${joinColumn.referencedColumn!.propertyName}`
            },
        )
        const inverseJoinColumnConditions =
            relation.inverseRelation!.inverseJoinColumns.map(
                (inverseJoinColumn) => {
                    return `${joinAlias}.${inverseJoinColumn.propertyName} IN (:...${inverseJoinColumn.propertyName})`
                },
            )
        const parameters = relation.inverseRelation!.inverseJoinColumns.reduce(
            (parameters, joinColumn) => {
                parameters[joinColumn.propertyName] = entities.map((entity) =>
                    joinColumn.referencedColumn!.getEntityValue(entity, true),
                )
                return parameters
            },
            {} as ObjectLiteral,
        )

        qb.innerJoin(
            joinAlias,
            joinAlias,
            [...joinColumnConditions, ...inverseJoinColumnConditions].join(
                " AND ",
            ),
        ).setParameters(parameters)

        this.applyEagerRelations(qb, loadEagerRelations)

        return qb.getMany()
    }

    /**
     * Applies eager relation loading to the given query builder based on the
     * configured relation load strategy.
     *
     * @param qb
     * @param loadEagerRelations
     */
    private applyEagerRelations(
        qb: SelectQueryBuilder<any>,
        loadEagerRelations?: boolean,
    ): void {
        if (loadEagerRelations === false) return

        const mainAlias = qb.expressionMap.mainAlias
        if (!mainAlias) return

        if (qb.expressionMap.relationLoadStrategy === "query") {
            qb.concatRelationMetadata(...mainAlias.metadata.eagerRelations)
        } else {
            FindOptionsUtils.joinEagerRelations(
                qb,
                qb.alias,
                mainAlias.metadata,
            )
        }
    }

    /**
     * Wraps given entity and creates getters/setters for its given relation
     * to be able to lazily load data when accessing this relation.
     *
     * @param relation
     * @param entity
     * @param queryRunner
     * @param relationOwner Root entity containing the relation when it is embedded.
     */
    enableLazyLoad(
        relation: RelationMetadata,
        entity: ObjectLiteral,
        queryRunner?: QueryRunner,
        relationOwner?: ObjectLiteral,
    ) {
        if (relation.embeddedMetadata && !relationOwner) {
            this.enableLazyLoadOnEmbedded(
                relation,
                entity,
                relation.embeddedMetadata.parentPropertyNames,
                queryRunner,
            )
            return
        }

        const relationLoader = this
        const initialValue = Object.getOwnPropertyDescriptor(
            entity,
            relation.propertyName,
        )?.value
        const dataIndex = "__" + relation.propertyName + "__" // in what property of the entity loaded data will be stored
        const promiseIndex = "__promise_" + relation.propertyName + "__" // in what property of the entity loading promise will be stored
        const resolveIndex = "__has_" + relation.propertyName + "__" // indicates if relation data already was loaded or not, we need this flag if loaded data is empty

        const setData = (entity: ObjectLiteral, value: any) => {
            entity[dataIndex] = value
            entity[resolveIndex] = true
            delete entity[promiseIndex]
            return value
        }
        const setPromise = (entity: ObjectLiteral, value: Promise<any>) => {
            delete entity[resolveIndex]
            delete entity[dataIndex]
            entity[promiseIndex] = value
            // eslint-disable-next-line @typescript-eslint/no-floating-promises
            value.then(
                // ensure different value is not assigned yet
                (result) =>
                    entity[promiseIndex] === value
                        ? setData(entity, result)
                        : result,
            )
            return value
        }

        Object.defineProperty(entity, relation.propertyName, {
            get: function () {
                if (
                    this[resolveIndex] === true ||
                    this[dataIndex] !== undefined
                )
                    // if related data already was loaded then simply return it
                    return Promise.resolve(this[dataIndex])

                if (this[promiseIndex])
                    // if related data is loading then return a promise relationLoader loads it
                    return this[promiseIndex]

                // nothing is loaded yet, load relation data and save it in the model once they are loaded
                const loader = relationLoader
                    .load(relation, relationOwner ?? this, queryRunner)
                    .then((result) =>
                        relation.isOneToOne || relation.isManyToOne
                            ? result.length === 0
                                ? null
                                : result[0]
                            : result,
                    )
                return setPromise(this, loader)
            },
            set: function (value: any | Promise<any>) {
                if (value instanceof Promise) {
                    // if set data is a promise then wait for its resolve and save in the object
                    // eslint-disable-next-line @typescript-eslint/no-floating-promises
                    setPromise(this, value)
                } else {
                    // if its direct data set (non promise, probably not safe-typed)
                    setData(this, value)
                }
            },
            configurable: true,
            enumerable: false,
        })

        if (initialValue !== undefined)
            entity[relation.propertyName] = initialValue
    }

    /**
     * Binds lazy relations when an embedded value is attached, without creating
     * missing embedded objects or running their constructors.
     *
     * @param relation
     * @param entity
     * @param propertyNames
     * @param queryRunner
     * @param relationOwner
     */
    private enableLazyLoadOnEmbedded(
        relation: RelationMetadata,
        entity: ObjectLiteral,
        propertyNames: string[],
        queryRunner?: QueryRunner,
        relationOwner?: ObjectLiteral,
    ): void {
        const propertyName = propertyNames[0]
        let properties = this.lazyEmbeddedProperties.get(entity)
        if (!properties) {
            properties = new Map()
            this.lazyEmbeddedProperties.set(entity, properties)
        }

        let bindings = properties.get(propertyName)
        if (!bindings) {
            bindings = new Map()
            properties.set(propertyName, bindings)
            const callbacks = bindings
            const descriptor = Object.getOwnPropertyDescriptor(
                entity,
                propertyName,
            )
            let value = entity[propertyName]

            Object.defineProperty(entity, propertyName, {
                get:
                    descriptor?.get ??
                    function () {
                        return value
                    },
                set: function (embeddedValue: any) {
                    if (this === entity) {
                        if (descriptor?.set) {
                            descriptor.set.call(this, embeddedValue)
                        } else {
                            value = embeddedValue
                        }
                        Object.defineProperty(this, propertyName, {
                            enumerable: true,
                        })
                    } else {
                        // An inherited setter must store each instance's value separately.
                        Object.defineProperty(this, propertyName, {
                            value: embeddedValue,
                            configurable: true,
                            enumerable: true,
                            writable: true,
                        })
                    }
                    for (const bind of callbacks.values()) bind(this)
                },
                configurable: true,
                enumerable: descriptor?.enumerable ?? false,
            })
        }

        bindings.set(relation, (instance) => {
            this.enableLazyLoadOnEmbedded(
                relation,
                instance,
                propertyNames,
                queryRunner,
                relationOwner,
            )
        })

        const embedded = entity[propertyName]
        if (embedded === null || typeof embedded !== "object") return

        if (propertyNames.length === 1) {
            this.enableLazyLoad(
                relation,
                embedded,
                queryRunner,
                relationOwner ?? entity,
            )
        } else {
            this.enableLazyLoadOnEmbedded(
                relation,
                embedded,
                propertyNames.slice(1),
                queryRunner,
                relationOwner ?? entity,
            )
        }
    }
}
