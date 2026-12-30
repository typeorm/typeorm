import type {
    DatabaseType,
    DataSourceOptions,
    Driver,
    EntitySchema,
    EntitySubscriberInterface,
    InsertEvent,
    Logger,
    NamingStrategyInterface,
    QueryRunner,
} from "../../src"
import { DataSource, getMetadataArgsStorage, Table } from "../../src"
import type { QueryResultCache } from "../../src/cache/QueryResultCache"
import type { SpannerPostgresDataSourceOptions } from "../../src/driver/spanner-postgres/SpannerPostgresDataSourceOptions"
import path from "path"
import { ObjectUtils } from "../../src/util/ObjectUtils"
import type { EntitySubscriberMetadataArgs } from "../../src/metadata-args/EntitySubscriberMetadataArgs"

/**
 * Interface in which data is stored in ormconfig.json of the project.
 */
export type TestingConnectionOptions = DataSourceOptions & {
    /**
     * Indicates if this connection should be skipped.
     */
    skip?: boolean

    /**
     * If set to true then tests for this driver wont run until implicitly defined "enabledDrivers" section.
     */
    disabledIfNotEnabledImplicitly?: boolean
}

/**
 * Options used to create a connection for testing purposes.
 */
export interface TestingOptions {
    /**
     * Dirname of the test directory.
     * If specified, entities will be loaded from that directory.
     */
    __dirname?: string

    /**
     * List of enabled drivers for the given test suite.
     */
    enabledDrivers?: DatabaseType[]

    /**
     * List of drivers that should be excluded from this test suite. Applied
     * after enabledDrivers — use this to opt a specific driver out of a test
     * without enumerating every other driver. Typical use: marking a test as
     * incompatible with a particular driver until the driver side is fixed.
     */
    disabledDrivers?: DatabaseType[]

    /**
     * Opts a test into the `spanner-postgres` driver. By default
     * `disabledDrivers: ["spanner"]` also excludes `spanner-postgres`, and
     * `enabledDrivers: ["spanner"]` does not include it: the PostgreSQL
     * dialect of Spanner differs from GoogleSQL in many ways, so only the
     * tests that are known to pass on it opt in. Has no effect on other
     * drivers.
     */
    spannerPostgres?: boolean

    /**
     * Entities needs to be included in the connection for the given test suite.
     */
    entities?: (string | Function | EntitySchema<any>)[]

    /**
     * Migrations needs to be included in connection for the given test suite.
     */
    migrations?: (string | Function)[]

    /**
     * Subscribers needs to be included in the connection for the given test suite.
     */
    subscribers?: (string | Function)[]

    /**
     * Indicates if schema sync should be performed or not.
     */
    schemaCreate?: boolean

    /**
     * Indicates if schema should be dropped on connection setup.
     */
    dropSchema?: boolean

    /**
     * Enables or disables logging.
     */
    logging?: boolean

    /**
     * Schema name used for postgres driver.
     */
    schema?: string

    /**
     * Naming strategy defines how auto-generated names for such things like table name, or table column gonna be
     * generated.
     */
    namingStrategy?: NamingStrategyInterface

    /**
     * Typeorm metadata table name, in case of different name from "typeorm_metadata".
     * Accepts single string name.
     */
    metadataTableName?: string

    /**
     * Schema name used for postgres driver.
     */
    cache?:
        | boolean
        | {
              /**
               * Type of caching.
               *
               * - "database" means cached values will be stored in the separate table in database. This is default value.
               * - "mongodb" means cached values will be stored in mongodb database. You must provide mongodb connection options.
               * - "redis" means cached values will be stored inside redis. You must provide redis connection options.
               */
              readonly type?:
                  "database" | "redis" | "ioredis" | "ioredis/cluster" // todo: add mongodb and other cache providers as well in the future

              /**
               * Factory function for custom cache providers that implement QueryResultCache.
               */
              readonly provider?: (connection: DataSource) => QueryResultCache

              /**
               * Used to provide mongodb / redis connection options.
               */
              options?: any

              /**
               * If set to true then queries (using find methods and QueryBuilder's methods) will always be cached.
               */
              alwaysEnabled?: boolean

              /**
               * Time in milliseconds in which cache will expire.
               * This can be setup per-query.
               * Default value is 1000 which is equivalent to 1 second.
               */
              duration?: number
          }

    /**
     * Options that may be specific to a driver.
     * They are passed down to the enabled drivers.
     */
    driverSpecific?: object

    /**
     * Factory to create a logger for each test connection.
     */
    createLogger?: () =>
        | "advanced-console"
        | "simple-console"
        | "formatted-console"
        | "file"
        | "debug"
        | Logger

    relationLoadStrategy?: "join" | "query"

    /**
     * Allows automatic isolation of where clauses
     */
    isolateWhereStatements?: boolean
}

/**
 * Creates a testing connection options for the given driver type based on the configuration in the ormconfig.json
 * and given options that can override some of its configuration for the test-specific use case.
 */
export function setupSingleTestingConnection(
    driverType: DatabaseType,
    options: TestingOptions,
): DataSourceOptions | undefined {
    const testingConnections = setupTestingConnections({
        entities: options.entities ?? [],
        subscribers: options.subscribers ?? [],
        dropSchema: options.dropSchema ?? false,
        schemaCreate: options.schemaCreate ?? false,
        enabledDrivers: [driverType],
        cache: options.cache,
        schema: options.schema ?? undefined,
        namingStrategy: options.namingStrategy ?? undefined,
    })
    if (!testingConnections.length) return undefined

    return testingConnections[0]
}

/**
 * Loads test connection options from ormconfig.json file.
 */
function getOrmFilepath(): string {
    try {
        try {
            // first checks build/compiled
            // useful for docker containers in order to provide a custom config
            return require.resolve(__dirname + "/../../ormconfig.json")
        } catch {
            // fallbacks to the root config
            return require.resolve(__dirname + "/../../../../ormconfig.json")
        }
    } catch {
        throw new Error(
            `Cannot find ormconfig.json file in the root of the project. To run tests please create ormconfig.json file` +
                ` in the root of the project (near ormconfig.sample.json, you need to copy ormconfig.sample.json into ormconfig.json` +
                ` and change all database settings to match your local environment settings).`,
        )
    }
}

export function getTypeOrmConfig(): TestingConnectionOptions[] {
    return require(getOrmFilepath())
}

/**
 * Creates a testing connections options based on the configuration in the ormconfig.json
 * and given options that can override some of its configuration for the test-specific use case.
 */
export function setupTestingConnections(
    options?: TestingOptions,
): DataSourceOptions[] {
    const ormConfigConnectionOptionsArray = getTypeOrmConfig()

    if (!ormConfigConnectionOptionsArray.length)
        throw new Error(
            `No connections setup in ormconfig.json file. Please create configurations for each database type to run tests.`,
        )

    return ormConfigConnectionOptionsArray
        .filter((connectionOptions) => {
            if (connectionOptions.skip === true) return false

            if (options?.disabledDrivers?.includes(connectionOptions.type!))
                return false

            if (
                connectionOptions.type === "spanner-postgres" &&
                options?.disabledDrivers?.includes("spanner") &&
                !options.spannerPostgres
            )
                return false

            if (options?.enabledDrivers?.length)
                return (
                    options.enabledDrivers.indexOf(connectionOptions.type!) !==
                    -1
                ) // ! is temporary

            if (connectionOptions.disabledIfNotEnabledImplicitly === true)
                return false

            return true
        })
        .map((connectionOptions) => {
            let newOptions: any = Object.assign(
                {},
                connectionOptions as DataSourceOptions,
                {
                    entities: options?.entities ?? [],
                    migrations: options?.migrations ?? [],
                    subscribers: options?.subscribers ?? [],
                    dropSchema: options?.dropSchema ?? false,
                    cache: options?.cache,
                },
            )
            if (options?.driverSpecific)
                newOptions = Object.assign(
                    {},
                    options.driverSpecific,
                    newOptions,
                )
            if (options?.schemaCreate)
                newOptions.synchronize = options.schemaCreate
            if (options?.schema) newOptions.schema = options.schema
            if (options?.logging !== undefined)
                newOptions.logging = options.logging
            if (options?.createLogger !== undefined)
                newOptions.logger = options.createLogger()
            if (options?.__dirname)
                newOptions.entities = [options.__dirname + "/entity/*{.js,.ts}"]
            if (options?.__dirname)
                newOptions.migrations = [
                    options.__dirname + "/migration/*{.js,.ts}",
                ]
            if (options?.namingStrategy)
                newOptions.namingStrategy = options.namingStrategy
            if (options?.metadataTableName)
                newOptions.metadataTableName = options.metadataTableName
            if (options?.relationLoadStrategy)
                newOptions.relationLoadStrategy = options.relationLoadStrategy
            if (options?.isolateWhereStatements)
                newOptions.isolateWhereStatements =
                    options.isolateWhereStatements

            newOptions.baseDirectory = path.dirname(getOrmFilepath())

            return newOptions
        })
}

class GeneratedColumnReplacerSubscriber implements EntitySubscriberInterface {
    static globalIncrementValues: { [entityName: string]: number } = {}
    beforeInsert(event: InsertEvent<any>): Promise<any> | void {
        event.metadata.columns.map((column) => {
            if (column.generationStrategy === "increment") {
                if (
                    !GeneratedColumnReplacerSubscriber.globalIncrementValues[
                        event.metadata.tableName
                    ]
                ) {
                    GeneratedColumnReplacerSubscriber.globalIncrementValues[
                        event.metadata.tableName
                    ] = 0
                }
                GeneratedColumnReplacerSubscriber.globalIncrementValues[
                    event.metadata.tableName
                ] += 1

                column.setEntityValue(
                    event.entity,
                    GeneratedColumnReplacerSubscriber.globalIncrementValues[
                        event.metadata.tableName
                    ],
                )
            } else if (
                (column.isCreateDate || column.isUpdateDate) &&
                !column.getEntityValue(event.entity)
            ) {
                column.setEntityValue(event.entity, new Date())
            } else if (
                !column.isCreateDate &&
                !column.isUpdateDate &&
                !column.isVirtual &&
                column.default !== undefined &&
                column.getEntityValue(event.entity) === undefined
            ) {
                column.setEntityValue(event.entity, column.default)
            }
        })
    }
}
getMetadataArgsStorage().entitySubscribers.push({
    target: GeneratedColumnReplacerSubscriber,
} as EntitySubscriberMetadataArgs)

const spannerPostgresDatabases = new Set<string>()

/**
 * Creates, if missing, the PostgreSQL dialect database of a `spanner-postgres`
 * connection. The emulator only starts with a GoogleSQL database, and a
 * database dialect can only be chosen when it is created.
 */
async function ensureSpannerPostgresDatabase(
    options: SpannerPostgresDataSourceOptions & {
        host?: string
        port?: number
    },
): Promise<void> {
    const databaseId = options.databaseId!
    if (spannerPostgresDatabases.has(databaseId)) return

    process.env.SPANNER_EMULATOR_HOST = `${options.host ?? "localhost"}:${options.port ?? 9010}`

    const { Spanner } = await import("@google-cloud/spanner")
    const spanner = new Spanner({ projectId: options.projectId })
    const instance = spanner.instance(options.instanceId!)

    const [exists] = await instance.database(databaseId).exists()
    if (!exists) {
        const [, operation] = await instance.createDatabase(databaseId, {
            databaseDialect: "POSTGRESQL",
            // the client would otherwise send GoogleSQL quoting
            createStatement: `CREATE DATABASE "${databaseId}"`,
        } as any)
        await operation.promise()
    }
    await spanner.close()
    spannerPostgresDatabases.add(databaseId)
}

export function createDataSource(options: DataSourceOptions): DataSource {
    if (options.type === "spanner" || options.type === "spanner-postgres") {
        const spannerOptions = options as DataSourceOptions & {
            host?: string
            port?: number
        }

        process.env.SPANNER_EMULATOR_HOST = `${spannerOptions.host ?? "localhost"}:${spannerOptions.port ?? 9010}`
        process.env.METADATA_SERVER_DETECTION = "none"

        if (Array.isArray(options.subscribers)) {
            options.subscribers.push(
                GeneratedColumnReplacerSubscriber as Function,
            )
        } else if (ObjectUtils.isObject(options.subscribers)) {
            options.subscribers["GeneratedColumnReplacer"] =
                GeneratedColumnReplacerSubscriber
        } else {
            options = {
                ...options,
                subscribers: {
                    GeneratedColumnReplacer: GeneratedColumnReplacerSubscriber,
                },
            }
        }
    }

    return new DataSource(options)
}

/**
 * Creates a testing connections based on the configuration in the ormconfig.json
 * and given options that can override some of its configuration for the test-specific use case.
 */
export async function createTestingConnections(
    options?: TestingOptions,
): Promise<DataSource[]> {
    const dataSourceOptions = setupTestingConnections(options)
    const dataSources: DataSource[] = []
    for (const options of dataSourceOptions) {
        if (options.type === "spanner-postgres")
            await ensureSpannerPostgresDatabase(options)
        const dataSource = createDataSource(options)
        await dataSource.initialize()
        dataSources.push(dataSource)
    }

    await Promise.all(
        dataSources.map(async (connection) => {
            // create new databases
            const databases: string[] = []
            connection.entityMetadatas.forEach((metadata) => {
                if (
                    metadata.database &&
                    databases.indexOf(metadata.database) === -1
                )
                    databases.push(metadata.database)
            })

            const queryRunner = connection.createQueryRunner()

            for (const database of databases) {
                await queryRunner.createDatabase(database, true)
            }

            if (connection.driver.options.type === "cockroachdb") {
                await queryRunner.query(
                    `ALTER RANGE default CONFIGURE ZONE USING num_replicas = 1, gc.ttlseconds = 60;`,
                )
                await queryRunner.query(
                    `ALTER DATABASE system CONFIGURE ZONE USING num_replicas = 1, gc.ttlseconds = 60;`,
                )
                await queryRunner.query(
                    `ALTER TABLE system.public.jobs CONFIGURE ZONE USING num_replicas = 1, gc.ttlseconds = 60;`,
                )
                await queryRunner.query(
                    `ALTER RANGE meta CONFIGURE ZONE USING num_replicas = 1, gc.ttlseconds = 60;`,
                )
                await queryRunner.query(
                    `ALTER RANGE system CONFIGURE ZONE USING num_replicas = 1, gc.ttlseconds = 60;`,
                )
                await queryRunner.query(
                    `ALTER RANGE liveness CONFIGURE ZONE USING num_replicas = 1, gc.ttlseconds = 60;`,
                )
                await queryRunner.query(
                    `SET CLUSTER SETTING jobs.retention_time = '180s';`,
                )
                await queryRunner.query(
                    `SET CLUSTER SETTING kv.range_merge.queue_interval = '200ms'`,
                )
                await queryRunner.query(
                    `SET CLUSTER SETTING sql.defaults.experimental_temporary_tables.enabled = 'true';`,
                )
                await queryRunner.query(
                    `SET CLUSTER SETTING sql.txn.repeatable_read_isolation.enabled = 'true';`,
                )
            }

            if (connection.driver.options.type === "mysql") {
                await queryRunner.query(
                    `UPDATE performance_schema.setup_instruments
                        SET ENABLED = 'YES', TIMED = 'YES'
                        WHERE NAME = 'transaction'`,
                )
                await queryRunner.query(
                    `UPDATE performance_schema.setup_consumers
                        SET ENABLED = 'YES'
                        WHERE NAME LIKE 'events_transactions%'`,
                )
            }

            // create new schemas
            const schemaPaths: Set<string> = new Set()
            connection.entityMetadatas
                .filter((entityMetadata) => !!entityMetadata.schema)
                .forEach((entityMetadata) => {
                    let schema = entityMetadata.schema!

                    if (entityMetadata.database) {
                        schema = `${entityMetadata.database}.${schema}`
                    }

                    schemaPaths.add(schema)
                })

            const schema = connection.driver.options?.hasOwnProperty("schema")
                ? (connection.driver.options as any).schema
                : undefined

            if (schema) {
                schemaPaths.add(schema)
            }

            for (const schemaPath of schemaPaths) {
                try {
                    await queryRunner.createSchema(schemaPath, true)
                } catch {
                    // Do nothing
                }
            }

            await queryRunner.release()
        }),
    )

    return dataSources
}

/**
 * Closes testing connections if they are connected.
 */
export async function closeTestingConnections(connections: DataSource[]) {
    if (!connections || connections.length === 0) {
        return
    }

    await Promise.all(
        connections.map(async (connection) => {
            if (connection?.isInitialized) {
                // Spanner foreign key names are unique in the whole database,
                // so the tables a test leaves in its schemas would conflict
                // with the same tables another test creates in other schemas
                if (connection.options.type === "spanner-postgres") {
                    const queryRunner = connection.createQueryRunner()
                    try {
                        await queryRunner.clearDatabase()
                    } finally {
                        await queryRunner.release()
                    }
                }
                await connection.destroy()
            }
        }),
    )
}

/**
 * Reloads all databases for all given connections.
 */
export async function reloadTestingDatabases(connections: DataSource[]) {
    GeneratedColumnReplacerSubscriber.globalIncrementValues = {}
    await Promise.all(
        connections.map((connection) => connection.synchronize(true)),
    )
}

/**
 * Generates random text array with custom length.
 */
export function generateRandomText(length: number): string {
    let text = ""
    const characters =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

    for (let i = 0; i <= length; i++)
        text += characters.charAt(Math.floor(Math.random() * characters.length))

    return text
}

/**
 * Creates typeorm service table for storing user defined Views and generate columns.
 */
export async function createTypeormMetadataTable(
    driver: Driver,
    queryRunner: QueryRunner,
) {
    const schema = driver.schema
    const database = driver.database
    const typeormMetadataTable = driver.buildTableName(
        "typeorm_metadata",
        schema,
        database,
    )

    await queryRunner.createTable(
        new Table({
            database: database,
            schema: schema,
            name: typeormMetadataTable,
            columns: [
                {
                    name: "type",
                    type: driver.normalizeType({
                        type: driver.mappedDataTypes.metadataType,
                    }),
                    isNullable: false,
                },
                {
                    name: "database",
                    type: driver.normalizeType({
                        type: driver.mappedDataTypes.metadataDatabase,
                    }),
                    isNullable: true,
                },
                {
                    name: "schema",
                    type: driver.normalizeType({
                        type: driver.mappedDataTypes.metadataSchema,
                    }),
                    isNullable: true,
                },
                {
                    name: "table",
                    type: driver.normalizeType({
                        type: driver.mappedDataTypes.metadataTable,
                    }),
                    isNullable: true,
                },
                {
                    name: "name",
                    type: driver.normalizeType({
                        type: driver.mappedDataTypes.metadataName,
                    }),
                    isNullable: true,
                },
                {
                    name: "value",
                    type: driver.normalizeType({
                        type: driver.mappedDataTypes.metadataValue,
                    }),
                    isNullable: true,
                },
            ],
        }),
        true,
    )
}

export function withPlatform<R>(platform: string, fn: () => R): R {
    const realPlatform = process.platform

    Object.defineProperty(process, `platform`, {
        configurable: true,
        value: platform,
    })

    const result = fn()

    Object.defineProperty(process, `platform`, {
        configurable: true,
        value: realPlatform,
    })

    return result
}
