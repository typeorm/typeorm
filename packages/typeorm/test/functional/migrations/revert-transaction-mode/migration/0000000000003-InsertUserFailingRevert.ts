import type { MigrationInterface } from "../../../../../src/migration/MigrationInterface"
import type { QueryRunner } from "../../../../../src/query-runner/QueryRunner"

/**
 * Does not override the transaction mode. Its `down` deletes the user and
 * then fails, so the user only survives if the revert ran in a transaction.
 */
export class InsertUserFailingRevert0000000000003 implements MigrationInterface {
    public async up(queryRunner: QueryRunner) {
        await queryRunner.query(`INSERT INTO "users" ("name") VALUES ('test')`)
    }

    public async down(queryRunner: QueryRunner) {
        await queryRunner.query(`DELETE FROM "users"`)
        throw new Error("revert failed")
    }
}
