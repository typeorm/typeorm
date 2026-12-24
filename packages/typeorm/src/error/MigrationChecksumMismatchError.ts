import { TypeORMError } from "./TypeORMError"

/**
 * Thrown when an already-executed migration's generated SQL no longer matches
 * the checksum stored in the migrations table.
 */
export class MigrationChecksumMismatchError extends TypeORMError {
    readonly migrationName: string
    readonly storedChecksum: string
    readonly currentChecksum: string
    readonly currentSql: string

    constructor(
        migrationName: string,
        storedChecksum: string,
        currentChecksum: string,
        currentSql: string,
    ) {
        super(
            `Migration "${migrationName}" checksum mismatch (stored: ${storedChecksum}, current: ${currentChecksum}). Its SQL has changed since it was executed, or was generated differently in this environment. Current SQL without bound parameters:\n${currentSql}\nSet migrationsChecksumCheck to false to skip this check.`,
        )
        this.migrationName = migrationName
        this.storedChecksum = storedChecksum
        this.currentChecksum = currentChecksum
        this.currentSql = currentSql
    }
}
