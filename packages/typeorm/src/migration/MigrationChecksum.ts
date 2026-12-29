import type { DataSource } from "../data-source/DataSource"
import { SqlInMemory } from "../driver/SqlInMemory"
import { TypeORMError } from "../error/TypeORMError"
import { PlatformTools } from "../platform/PlatformTools"
import { QueryResult } from "../query-runner/QueryResult"
import type { QueryRunner } from "../query-runner/QueryRunner"
import { Broadcaster } from "../subscriber/Broadcaster"

/**
 * SQL text sent by a migration's `up()` method.
 */
export interface RecordedMigrationSql {
    /**
     * Statements in execution order, without bound parameter values and
     * without transaction control.
     */
    statements: string[]

    /**
     * False when the SQL can depend on the state of the database, so that
     * replaying `up()` is not guaranteed to produce the same statements.
     */
    reproducible: boolean
}

const TRANSACTION_CONTROL =
    /^(start transaction\b.*|begin( transaction| immediate| deferred| exclusive)?|commit( transaction)?|rollback\b.*|savepoint .*|release savepoint .*|set transaction .*|pragma read_uncommitted\b.*);?$/i

const COCKROACH_RETRY = /^rollback to savepoint cockroach_restart$/i

/**
 * Normalizes line endings, so that the same migration has the same checksum on
 * every platform.
 *
 * @param sql
 */
function normalizeSql(sql: string): string {
    return sql.replaceAll(/\r\n?/g, "\n").trim()
}

/**
 * Checks if a statement returns data from the database.
 *
 * @param sql
 */
function returnsRows(sql: string): boolean {
    if (/\breturning\b|\boutput\s+(inserted|deleted)\b/i.test(sql)) return true

    const statement = sql.replace(/^(\s|\(|--.*(\n|$)|\/\*[\s\S]*?\*\/)+/, "")
    if (/^with\b/i.test(statement)) {
        return !/\b(insert|update|delete|merge)\b/i.test(statement)
    }
    if (/^pragma\b/i.test(statement)) {
        return !statement.includes("=")
    }
    return /^(select|show|describe|desc|explain|values)\b/i.test(statement)
}

/**
 * Adds a statement to the recorded SQL, unless it only controls a transaction.
 *
 * @param recorded
 * @param query
 */
function recordStatement(recorded: RecordedMigrationSql, query: string): void {
    const sql = normalizeSql(query)
    if (COCKROACH_RETRY.test(sql)) {
        // the driver replays earlier statements of the transaction after this
        recorded.reproducible = false
    }
    if (!sql || TRANSACTION_CONTROL.test(sql)) return
    if (returnsRows(sql)) recorded.reproducible = false
    recorded.statements.push(sql)
}

/**
 * Computes the SHA-256 checksum of a migration from its name and SQL.
 *
 * @param name
 * @param statements
 */
export function computeMigrationChecksum(
    name: string,
    statements: string[],
): string {
    return PlatformTools.sha256(JSON.stringify([name, ...statements]))
}

/**
 * Checks if all SQL of a migration goes through `QueryRunner.query()`.
 * MongoDB has no SQL and Spanner sends DDL through a separate API.
 *
 * @param dataSource
 */
export function supportsMigrationChecksum(dataSource: DataSource): boolean {
    return !["mongodb", "spanner"].includes(dataSource.driver.options.type)
}

/**
 * Executes the callback and records the SQL it sends through the query runner.
 *
 * @param queryRunner
 * @param run
 */
export async function recordMigrationSql(
    queryRunner: QueryRunner,
    run: () => Promise<void>,
): Promise<RecordedMigrationSql> {
    const recorded: RecordedMigrationSql = {
        statements: [],
        reproducible: true,
    }
    const ownQuery = Object.getOwnPropertyDescriptor(queryRunner, "query")
    const ownStream = Object.getOwnPropertyDescriptor(queryRunner, "stream")
    const { query, stream } = queryRunner

    Object.defineProperties(queryRunner, {
        query: {
            configurable: true,
            writable: true,
            value: (sql: string, ...args: unknown[]) => {
                recordStatement(recorded, sql)
                return Reflect.apply(query, queryRunner, [sql, ...args])
            },
        },
        stream: {
            configurable: true,
            writable: true,
            value: (...args: unknown[]) => {
                recorded.reproducible = false
                return Reflect.apply(stream, queryRunner, args)
            },
        },
    })

    try {
        await run()
    } finally {
        restoreProperty(queryRunner, "query", ownQuery)
        restoreProperty(queryRunner, "stream", ownStream)
    }

    return recorded
}

/**
 * Restores an own property, or removes it if there was none before.
 *
 * @param target
 * @param key
 * @param descriptor
 */
function restoreProperty(
    target: object,
    key: string,
    descriptor: PropertyDescriptor | undefined,
): void {
    if (descriptor) {
        Object.defineProperty(target, key, descriptor)
    } else {
        Reflect.deleteProperty(target, key)
    }
}

/**
 * Creates a query runner that records SQL instead of sending it. It keeps its
 * own state, so the given query runner is not modified, and rejects attempts to
 * reach the database through the data source.
 *
 * @param queryRunner
 * @param recorded
 * @param inTransaction whether the migration is executed in a transaction
 */
export function createRecordingQueryRunner(
    queryRunner: QueryRunner,
    recorded: RecordedMigrationSql,
    inTransaction: boolean,
): QueryRunner {
    const rejectConnection = () => {
        throw new TypeORMError(
            `The migration uses a database connection other than its query runner.`,
        )
    }
    let transactionDepth = inTransaction ? 1 : 0
    const startTransaction = async () => {
        transactionDepth++
    }
    const endTransaction = async () => {
        transactionDepth--
    }

    const dataSource: DataSource = Object.create(queryRunner.dataSource, {
        createQueryRunner: { value: rejectConnection },
        subscribers: { value: [] },
    })
    Object.defineProperty(dataSource, "manager", {
        value: dataSource.createEntityManager(),
    })

    const recorder: QueryRunner = Object.create(queryRunner, {
        dataSource: { value: dataSource },
        data: { value: { ...queryRunner.data }, writable: true },
        loadedTables: { value: [], writable: true },
        loadedViews: { value: [], writable: true },
        cachedTablePaths: { value: {}, writable: true },
        sqlInMemory: { value: new SqlInMemory(), writable: true },
        sqlMemoryMode: { value: false, writable: true },
        connect: { value: async () => rejectConnection() },
        stream: { value: async () => rejectConnection() },
        isTransactionActive: { get: () => transactionDepth > 0 },
        startTransaction: { value: startTransaction },
        commitTransaction: { value: endTransaction },
        rollbackTransaction: { value: endTransaction },
        release: { value: async () => {} },
        query: {
            value: async (
                sql: string,
                _parameters?: unknown,
                useStructuredResult = false,
            ) => {
                recordStatement(recorded, sql)
                if (!useStructuredResult) return []
                const result = new QueryResult()
                result.raw = []
                return result
            },
        },
    })
    Object.defineProperties(recorder, {
        broadcaster: { value: new Broadcaster(recorder) },
        manager: { value: dataSource.createEntityManager(recorder) },
    })

    return recorder
}
