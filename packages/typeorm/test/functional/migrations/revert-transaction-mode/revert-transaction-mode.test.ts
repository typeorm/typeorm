import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { CreateUsers0000000000001 } from "./migration/0000000000001-CreateUsers"
import { InsertUser0000000000002 } from "./migration/0000000000002-InsertUser"
import { CreateIndexConcurrently0000000000003 } from "./migration/0000000000003-CreateIndexConcurrently"
import { revertLog } from "./migration/revert-log"

describe("migrations > revert > transaction mode", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            enabledDrivers: ["postgres"],
            schemaCreate: false,
            dropSchema: true,
            migrations: [
                CreateUsers0000000000001,
                InsertUser0000000000002,
                CreateIndexConcurrently0000000000003,
            ],
        })
    })

    beforeEach(async () => {
        revertLog.length = 0
        await reloadTestingDatabases(dataSources)
    })
    after(() => closeTestingConnections(dataSources))

    const hasIndex = async (dataSource: DataSource) => {
        const queryRunner = dataSource.createQueryRunner()
        try {
            const table = await queryRunner.getTable("users")
            return !!table?.indices.some(
                (index) => index.name === "users_name_idx",
            )
        } finally {
            await queryRunner.release()
        }
    }

    const hasUsersTable = async (dataSource: DataSource) => {
        const queryRunner = dataSource.createQueryRunner()
        try {
            return await queryRunner.hasTable("users")
        } finally {
            await queryRunner.release()
        }
    }

    // When reverting, a migration without an override runs in a transaction
    // unless the transaction mode is `none`
    const modes = [
        { transaction: "all", defaultInTransaction: true },
        { transaction: "each", defaultInTransaction: true },
        { transaction: "none", defaultInTransaction: false },
    ] as const

    for (const { transaction, defaultInTransaction } of modes) {
        describe(`when transaction mode is "${transaction}"`, () => {
            it("should not revert in a transaction a migration that sets transaction to false", () =>
                Promise.all(
                    dataSources.map(async (dataSource) => {
                        // overrides are forbidden when running in the `all` mode
                        await dataSource.runMigrations({ transaction: "each" })
                        expect(await hasIndex(dataSource)).to.be.true

                        // fails with "DROP INDEX CONCURRENTLY cannot run inside
                        // a transaction block" if the override is not respected
                        await dataSource.undoLastMigration({ transaction })

                        expect(revertLog).to.deep.equal([
                            {
                                name: "CreateIndexConcurrently0000000000003",
                                inTransaction: false,
                            },
                        ])
                        expect(await hasIndex(dataSource)).to.be.false
                    }),
                ))

            it("should revert in a transaction a migration that sets transaction to true", () =>
                Promise.all(
                    dataSources.map(async (dataSource) => {
                        await dataSource.runMigrations({ transaction: "each" })
                        await dataSource.undoLastMigration({ transaction })
                        revertLog.length = 0

                        await dataSource.undoLastMigration({ transaction })

                        expect(revertLog).to.deep.equal([
                            {
                                name: "InsertUser0000000000002",
                                inTransaction: true,
                            },
                        ])
                        expect(
                            await dataSource.query(`SELECT * FROM "users"`),
                        ).to.have.length(0)
                    }),
                ))

            it(`should ${
                defaultInTransaction ? "" : "not "
            }revert in a transaction a migration that does not override the transaction mode`, () =>
                Promise.all(
                    dataSources.map(async (dataSource) => {
                        await dataSource.runMigrations({ transaction: "each" })
                        await dataSource.undoLastMigration({ transaction })
                        await dataSource.undoLastMigration({ transaction })
                        revertLog.length = 0

                        await dataSource.undoLastMigration({ transaction })

                        expect(revertLog).to.deep.equal([
                            {
                                name: "CreateUsers0000000000001",
                                inTransaction: defaultInTransaction,
                            },
                        ])
                        expect(await hasUsersTable(dataSource)).to.be.false
                    }),
                ))
        })
    }
})
