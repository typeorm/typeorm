import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../src/data-source/DataSource"
import type { MigrationInterface } from "../../../../src/migration/MigrationInterface"
import type { QueryRunner } from "../../../../src/query-runner/QueryRunner"
import { TableColumn } from "../../../../src/schema-builder/table/TableColumn"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Author } from "./entity/Author"
import { Post } from "./entity/Post"

class AddNickname1700000000000 implements MigrationInterface {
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

class AddNicknameWithoutTransaction1700000000000 extends AddNickname1700000000000 {
    transaction = false
}

class FailingMigration1700000000000 implements MigrationInterface {
    up(): Promise<void> {
        throw new Error("up failed")
    }

    async down(): Promise<void> {}
}

// https://github.com/typeorm/typeorm/issues/13232
describe("migrations > sqlite foreign keys", () => {
    let dataSources: DataSource[]

    const connect = async (migration: new () => MigrationInterface) => {
        dataSources = await createTestingConnections({
            entities: [Author, Post],
            migrations: [migration],
            enabledDrivers: ["better-sqlite3", "sqljs"],
            schemaCreate: true,
            dropSchema: true,
        })
    }

    const expectForeignKeysEnforced = (dataSource: DataSource) =>
        expect(
            dataSource.manager.insert(Post, { id: 2, author: { id: 404 } }),
        ).to.be.rejectedWith("FOREIGN KEY constraint failed")

    const expectReferencingRowsKept = async (
        dataSource: DataSource,
        transaction: "all" | "each" | "none",
    ) => {
        await dataSource.manager.insert(Author, { id: 1 })
        await dataSource.manager.insert(Post, { id: 1, author: { id: 1 } })

        const migrations = await dataSource.runMigrations({ transaction })
        expect(migrations).to.have.lengthOf(1)

        expect(await dataSource.manager.count(Post)).to.equal(1)
        await expectForeignKeysEnforced(dataSource)
    }

    describe("when a migration rebuilds a referenced table", () => {
        before(() => connect(AddNickname1700000000000))
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        for (const transaction of ["all", "each", "none"] as const) {
            it(`should keep the referencing rows (transaction: ${transaction})`, () =>
                Promise.all(
                    dataSources.map((dataSource) =>
                        expectReferencingRowsKept(dataSource, transaction),
                    ),
                ))
        }
    })

    describe("when the migration opts out of the transaction", () => {
        before(() => connect(AddNicknameWithoutTransaction1700000000000))
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        it("should keep the referencing rows", () =>
            Promise.all(
                dataSources.map((dataSource) =>
                    expectReferencingRowsKept(dataSource, "each"),
                ),
            ))
    })

    describe("when a migration without a transaction fails", () => {
        before(() => connect(FailingMigration1700000000000))
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        it("should enforce foreign keys again", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await expect(
                        dataSource.runMigrations({ transaction: "none" }),
                    ).to.be.rejectedWith("up failed")

                    await expectForeignKeysEnforced(dataSource)
                }),
            ))
    })
})
