import type { MigrationInterface } from "../../../../../src/migration/MigrationInterface"
import type { QueryRunner } from "../../../../../src/query-runner/QueryRunner"
import { revertLog } from "./revert-log"

/**
 * Must never run in a transaction: postgres rejects
 * `CREATE INDEX CONCURRENTLY` / `DROP INDEX CONCURRENTLY` inside one.
 */
export class CreateIndexConcurrently0000000000003 implements MigrationInterface {
    public transaction = false

    public async up(queryRunner: QueryRunner) {
        await queryRunner.query(
            `CREATE INDEX CONCURRENTLY "users_name_idx" ON "users" ("name")`,
        )
    }

    public async down(queryRunner: QueryRunner) {
        revertLog.push({
            name: this.constructor.name,
            inTransaction: queryRunner.isTransactionActive,
        })
        await queryRunner.query(`DROP INDEX CONCURRENTLY "users_name_idx"`)
    }
}
