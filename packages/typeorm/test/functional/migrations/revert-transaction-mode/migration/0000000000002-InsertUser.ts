import type { MigrationInterface } from "../../../../../src/migration/MigrationInterface"
import type { QueryRunner } from "../../../../../src/query-runner/QueryRunner"
import { revertLog } from "./revert-log"

/**
 * Always requires a transaction.
 */
export class InsertUser0000000000002 implements MigrationInterface {
    public transaction = true

    public async up(queryRunner: QueryRunner) {
        await queryRunner.query(`INSERT INTO "users" ("name") VALUES ('test')`)
    }

    public async down(queryRunner: QueryRunner) {
        revertLog.push({
            name: this.constructor.name,
            inTransaction: queryRunner.isTransactionActive,
        })
        await queryRunner.query(`DELETE FROM "users" WHERE "name" = 'test'`)
    }
}
