import type { MigrationInterface } from "../../../../../src/migration/MigrationInterface"
import type { QueryRunner } from "../../../../../src/query-runner/QueryRunner"

/**
 * Always requires a transaction. Its `down` deletes the user and then fails,
 * so the user only survives if the revert ran in a transaction.
 */
export class InsertUserFailingRevertInTransaction0000000000004 implements MigrationInterface {
    public transaction = true

    public async up(queryRunner: QueryRunner) {
        await queryRunner.query(`INSERT INTO "users" ("name") VALUES ('test')`)
    }

    public async down(queryRunner: QueryRunner) {
        await queryRunner.query(`DELETE FROM "users"`)
        throw new Error("revert failed")
    }
}
