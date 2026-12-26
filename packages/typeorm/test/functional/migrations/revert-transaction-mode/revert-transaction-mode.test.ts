import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { ForbiddenTransactionModeOverrideError } from "../../../../src/error/ForbiddenTransactionModeOverrideError"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { CreateUsers0000000000001 } from "./migration/0000000000001-CreateUsers"
import { CreateIndexConcurrently0000000000002 } from "./migration/0000000000002-CreateIndexConcurrently"
import { InsertUserFailingRevert0000000000003 } from "./migration/0000000000003-InsertUserFailingRevert"
import { InsertUserFailingRevertInTransaction0000000000004 } from "./migration/0000000000004-InsertUserFailingRevertInTransaction"

describe("migrations > revert > transaction mode", () => {
    const countUsers = async (dataSource: DataSource) => {
        const [{ count }] = await dataSource.query(
            `SELECT COUNT(*)::int AS "count" FROM "users"`,
        )
        return count
    }

    describe("migration that sets transaction to false", () => {
        let dataSources: DataSource[]

        before(async () => {
            dataSources = await createTestingConnections({
                enabledDrivers: ["postgres"],
                schemaCreate: false,
                dropSchema: true,
                migrations: [
                    CreateUsers0000000000001,
                    CreateIndexConcurrently0000000000002,
                ],
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        const hasIndex = async (dataSource: DataSource) => {
            const queryRunner = dataSource.createQueryRunner()
            try {
                const table = await queryRunner.getTable("users")
                return table!.indices.some(
                    (index) => index.name === "users_name_idx",
                )
            } finally {
                await queryRunner.release()
            }
        }

        it(`should fail to be reverted when transaction mode is "all"`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await dataSource.runMigrations({ transaction: "each" })

                    await dataSource
                        .undoLastMigration({ transaction: "all" })
                        .should.be.rejectedWith(
                            ForbiddenTransactionModeOverrideError,
                            'Migrations "CreateIndexConcurrently0000000000002" override the transaction mode, but the global transaction mode is "all"',
                        )

                    expect(await hasIndex(dataSource)).to.be.true
                }),
            ))

        for (const transaction of ["each", "none"] as const) {
            it(`should not be reverted in a transaction when transaction mode is "${transaction}"`, () =>
                Promise.all(
                    dataSources.map(async (dataSource) => {
                        await dataSource.runMigrations({ transaction: "each" })
                        expect(await hasIndex(dataSource)).to.be.true

                        // postgres rejects `DROP INDEX CONCURRENTLY`
                        // when it is executed inside a transaction
                        await dataSource.undoLastMigration({ transaction })

                        expect(await hasIndex(dataSource)).to.be.false
                    }),
                ))
        }
    })

    describe("migration that sets transaction to true", () => {
        let dataSources: DataSource[]

        before(async () => {
            dataSources = await createTestingConnections({
                enabledDrivers: ["postgres"],
                schemaCreate: false,
                dropSchema: true,
                migrations: [
                    CreateUsers0000000000001,
                    InsertUserFailingRevertInTransaction0000000000004,
                ],
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        for (const transaction of ["all", "each", "none"] as const) {
            it(`should be rolled back when its revert fails and transaction mode is "${transaction}"`, () =>
                Promise.all(
                    dataSources.map(async (dataSource) => {
                        await dataSource.runMigrations({ transaction: "each" })

                        await dataSource
                            .undoLastMigration({ transaction })
                            .should.be.rejectedWith("revert failed")

                        expect(await countUsers(dataSource)).to.equal(1)
                    }),
                ))
        }
    })

    describe("migration that does not override the transaction mode", () => {
        let dataSources: DataSource[]

        before(async () => {
            dataSources = await createTestingConnections({
                enabledDrivers: ["postgres"],
                schemaCreate: false,
                dropSchema: true,
                migrations: [
                    CreateUsers0000000000001,
                    InsertUserFailingRevert0000000000003,
                ],
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))
        after(() => closeTestingConnections(dataSources))

        for (const transaction of ["all", "each"] as const) {
            it(`should be rolled back when its revert fails and transaction mode is "${transaction}"`, () =>
                Promise.all(
                    dataSources.map(async (dataSource) => {
                        await dataSource.runMigrations({ transaction: "each" })

                        await dataSource
                            .undoLastMigration({ transaction })
                            .should.be.rejectedWith("revert failed")

                        expect(await countUsers(dataSource)).to.equal(1)
                    }),
                ))
        }

        it(`should not be rolled back when its revert fails and transaction mode is "none"`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await dataSource.runMigrations({ transaction: "each" })

                    await dataSource
                        .undoLastMigration({ transaction: "none" })
                        .should.be.rejectedWith("revert failed")

                    expect(await countUsers(dataSource)).to.equal(0)
                }),
            ))
    })
})
