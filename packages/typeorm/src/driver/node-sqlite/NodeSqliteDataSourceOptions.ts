import type { BaseDataSourceOptions } from "../../data-source/BaseDataSourceOptions"

/**
 * Node.js built-in SQLite connection options.
 */
export interface NodeSqliteDataSourceOptions extends BaseDataSourceOptions {
    /**
     * Database type.
     */
    readonly type: "node-sqlite"

    /**
     * Database file path or ":memory:" for an in-memory database.
     */
    readonly database: string

    /**
     * Cache size of sqlite statement to speed up queries.
     * Default: 100.
     */
    readonly statementCacheSize?: number

    /**
     * Called with the native DatabaseSync instance before TypeORM uses it.
     * You can set pragmas, register plugins or register
     * functions or aggregates in this function.
     */
    readonly prepareDatabase?: (db: any) => void | Promise<void>

    /**
     * Open the database connection in readonly mode.
     * Default: false.
     */
    readonly readonly?: boolean

    /**
     * The number of milliseconds to wait when executing queries
     * on a locked database, before throwing a SQLITE_BUSY error.
     * Default: 5000.
     */
    readonly timeout?: number

    /**
     * Not supported by node-sqlite (synchronous, single-connection driver).
     */
    readonly poolSize?: never

    /**
     * Enables WAL mode. By default its disabled.
     *
     * @see https://www.sqlite.org/wal.html
     */
    readonly enableWAL?: boolean
}
