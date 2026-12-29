import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { MigrationExecutor } from "../../../../src/migration/MigrationExecutor"
import type { MigrationInterface } from "../../../../src/migration/MigrationInterface"
import type { QueryRunner } from "../../../../src/query-runner/QueryRunner"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Comment } from "./entity/Comment"
import { Post } from "./entity/Post"

class FailingMigration1700000000000 implements MigrationInterface {
    async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "temp" ("id" integer)`)
        throw new Error("up failed")
    }

    down(): Promise<void> {
        return Promise.reject(new Error("down failed"))
    }
}

describe("migrations > failed migration", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Post, Comment],
            migrations: [FailingMigration1700000000000],
            enabledDrivers: ["better-sqlite3", "sqljs"],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const expectForeignKeysEnforced = async (dataSource: DataSource) => {
        const [pragma] = await dataSource.query(`PRAGMA foreign_keys`)
        expect(pragma.foreign_keys).to.equal(1)

        await dataSource.manager
            .insert(Comment, { id: 1, postId: 404 })
            .should.be.rejectedWith("FOREIGN KEY constraint failed")
    }

    for (const transaction of ["all", "each"] as const) {
        it(`keeps foreign keys enforced when a migration fails (transaction: ${transaction})`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await dataSource
                        .runMigrations({ transaction })
                        .should.be.rejectedWith("up failed")

                    await expectForeignKeysEnforced(dataSource)
                }),
            ))

        for (const event of [
            "beforeTransactionStart",
            "afterTransactionStart",
        ] as const) {
            it(`keeps foreign keys enforced when ${event} throws (transaction: ${transaction})`, () =>
                Promise.all(
                    dataSources.map(async (dataSource) => {
                        const subscriber = {
                            [event]: () => {
                                throw new Error(`${event} failed`)
                            },
                        }
                        dataSource.subscribers.push(subscriber)
                        try {
                            await dataSource
                                .runMigrations({ transaction })
                                .should.be.rejectedWith(`${event} failed`)
                        } finally {
                            dataSource.subscribers.pop()
                        }

                        await expectForeignKeysEnforced(dataSource)
                    }),
                ))
        }
    }

    it("keeps foreign keys enforced when reverting a migration fails", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.runMigrations({ fake: true })

                await dataSource
                    .undoLastMigration({ transaction: "none" })
                    .should.be.rejectedWith("down failed")

                await expectForeignKeysEnforced(dataSource)
            }),
        ))

    it("throws the migration error when afterMigration fails too", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                queryRunner.afterMigration = () =>
                    Promise.reject(new Error("afterMigration failed"))
                const executor = new MigrationExecutor(dataSource, queryRunner)
                executor.transaction = "none"

                try {
                    const [migration] = await executor.getPendingMigrations()
                    await executor
                        .executeMigration(migration)
                        .should.be.rejectedWith("up failed")

                    executor.fake = true
                    await executor.executePendingMigrations()
                    executor.fake = false
                    await executor
                        .undoLastMigration()
                        .should.be.rejectedWith("down failed")
                } finally {
                    await queryRunner.query(`PRAGMA foreign_keys = ON`)
                    await queryRunner.release()
                }
            }),
        ))
})
