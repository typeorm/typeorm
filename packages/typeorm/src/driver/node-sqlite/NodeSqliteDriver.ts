import fs from "node:fs/promises"
import path from "node:path"
import type { DataSource } from "../../data-source"
import { TypeORMError } from "../../error"
import type { QueryRunner } from "../../query-runner/QueryRunner"
import { filepathToName, isAbsolute } from "../../util/PathUtils"
import { AbstractSqliteDriver } from "../sqlite-abstract/AbstractSqliteDriver"
import type { ColumnType } from "../types/ColumnTypes"
import type { ReplicationMode } from "../types/ReplicationMode"
import type { NodeSqliteDataSourceOptions } from "./NodeSqliteDataSourceOptions"
import { NodeSqliteQueryRunner } from "./NodeSqliteQueryRunner"

/**
 * Connects to SQLite using Node.js's built-in node:sqlite module.
 */
export class NodeSqliteDriver extends AbstractSqliteDriver {
    // -------------------------------------------------------------------------
    // Public Implemented Properties
    // -------------------------------------------------------------------------

    /**
     * DataSource options.
     */
    options: NodeSqliteDataSourceOptions

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(dataSource: DataSource) {
        super(dataSource)

        this.database = this.options.database
    }

    // -------------------------------------------------------------------------
    // Public Methods
    // -------------------------------------------------------------------------

    /**
     * Closes connection with database.
     */
    async disconnect(): Promise<void> {
        this.queryRunner = undefined
        this.databaseConnection.close()
    }

    /**
     * Creates a query runner used to execute database queries.
     *
     * @param mode
     */
    createQueryRunner(mode: ReplicationMode): QueryRunner {
        this.queryRunner ??= new NodeSqliteQueryRunner(this)

        return this.queryRunner
    }

    normalizeType(column: {
        type?: ColumnType
        length?: number | string
        precision?: number | null
        scale?: number
    }): string {
        if (
            typeof column.type === "function" &&
            column.type.prototype instanceof Uint8Array
        ) {
            return "blob"
        }

        return super.normalizeType(column)
    }

    async afterConnect(): Promise<void> {
        return this.attachDatabases()
    }

    /**
     * For SQLite, the database may be added in the decorator metadata. It will be a filepath to a database file.
     *
     * @param tableName
     * @param _schema
     * @param database
     */
    buildTableName(
        tableName: string,
        _schema?: string,
        database?: string,
    ): string {
        if (!database) return tableName
        if (this.getAttachedDatabaseHandleByRelativePath(database))
            return `${this.getAttachedDatabaseHandleByRelativePath(
                database,
            )}.${tableName}`

        if (database === this.options.database) return tableName

        // we use the decorated name as supplied when deriving attach handle (ideally without non-portable absolute path)
        const identifierHash = filepathToName(database)
        // decorated name will be assumed relative to main database file when non absolute. Paths supplied as absolute won't be portable
        const absFilepath = isAbsolute(database)
            ? database
            : path.join(this.getMainDatabasePath(), database)

        this.attachedDatabases[database] = {
            attachFilepathAbsolute: absFilepath,
            attachFilepathRelative: database,
            attachHandle: identifierHash,
        }

        return `${identifierHash}.${tableName}`
    }

    // -------------------------------------------------------------------------
    // Protected Methods
    // -------------------------------------------------------------------------

    /**
     * Creates connection with the database.
     */
    protected async createDatabaseConnection() {
        // Load lazily so other drivers still work on Node.js 20.
        this.sqlite = process.getBuiltinModule("node:sqlite")
        if (!this.sqlite?.StatementSync?.prototype.columns) {
            throw new TypeORMError(
                "The node-sqlite driver requires node:sqlite with StatementSync.columns() (Node.js 22.16+ or 24+).",
            )
        }

        const {
            database,
            readonly = false,
            timeout = 5000,
            prepareDatabase,
            enableWAL,
        } = this.options

        if (!Number.isInteger(timeout) || timeout < 0 || timeout > 2147483647) {
            throw new TypeORMError("Invalid SQLite busy timeout.")
        }
        if (!readonly && database !== ":memory:") {
            await this.createDatabaseDirectory(path.dirname(database))
        }

        const connection = new this.sqlite.DatabaseSync(database, {
            readOnly: readonly,
        })
        try {
            // The constructor's timeout option is not available on Node.js 22.16.
            connection.exec(`PRAGMA busy_timeout = ${timeout}`)
            await prepareDatabase?.(connection)
            connection.exec("PRAGMA foreign_keys = ON")
            if (enableWAL) connection.exec("PRAGMA journal_mode = WAL")
            return connection
        } catch (error) {
            connection.close()
            throw error
        }
    }

    /**
     * Auto creates database directory if it does not exist.
     *
     * @param dbPath
     */
    protected async createDatabaseDirectory(dbPath: string): Promise<void> {
        await fs.mkdir(dbPath, { recursive: true })
    }

    /**
     * Performs the attaching of the database files. The attachedDatabase should have been populated during calls to #buildTableName
     * during EntityMetadata production (see EntityMetadata#buildTablePath)
     *
     * https://sqlite.org/lang_attach.html
     */
    protected async attachDatabases() {
        // @todo - possibly check number of databases (but unqueriable at runtime sadly) - https://www.sqlite.org/limits.html#max_attached
        for (const { attachHandle, attachFilepathAbsolute } of Object.values(
            this.attachedDatabases,
        )) {
            await this.createDatabaseDirectory(
                path.dirname(attachFilepathAbsolute),
            )
            await this.dataSource.query("ATTACH ? AS ?", [
                attachFilepathAbsolute,
                attachHandle,
            ])
        }
    }

    protected getMainDatabasePath(): string {
        const optionsDb = this.options.database
        return path.dirname(
            isAbsolute(optionsDb)
                ? optionsDb
                : path.resolve(this.options.baseDirectory ?? ".", optionsDb),
        )
    }
}
