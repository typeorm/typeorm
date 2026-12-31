import type { MigrationInterface } from "../../../../../src/migration/MigrationInterface"
import type { QueryRunner } from "../../../../../src/query-runner/QueryRunner"
import { TableColumn } from "../../../../../src/schema-builder/table/TableColumn"

export class AddNickname1700000000000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.addColumn(
            "author",
            new TableColumn({
                name: "nickname",
                type: "varchar",
                isNullable: true,
            }),
        )
    }

    async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropColumn("author", "nickname")
    }
}
