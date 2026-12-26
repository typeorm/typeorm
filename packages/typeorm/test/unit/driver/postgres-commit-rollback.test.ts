import { expect } from "chai"
import sinon from "sinon"
import { DataSource } from "../../../src/data-source/DataSource"
import type { PostgresDriver } from "../../../src/driver/postgres/PostgresDriver"
import { QueryFailedError } from "../../../src/error/QueryFailedError"

describe("PostgresQueryRunner commit with ROLLBACK command tag", () => {
    let dataSource: DataSource
    let pgQuery: sinon.SinonStub
    let releaseConnection: sinon.SinonStub

    beforeEach(() => {
        dataSource = new DataSource({ type: "postgres", host: "localhost" })
        const driver = dataSource.driver as PostgresDriver
        pgQuery = sinon.stub()
        releaseConnection = sinon.stub()
        sinon.stub(driver, "obtainMasterConnection").resolves([
            {
                query: pgQuery,
                on: sinon.stub(),
                removeListener: sinon.stub(),
            },
            releaseConnection,
        ])
    })

    afterEach(() => sinon.restore())

    it("rejects commitTransaction and fires afterTransactionRollback when COMMIT returns ROLLBACK", async () => {
        pgQuery.callsFake((sql: string) => {
            if (sql === "COMMIT") {
                return Promise.resolve({
                    command: "ROLLBACK",
                    rows: [],
                    rowCount: null,
                })
            }
            return Promise.resolve({ command: sql, rows: [], rowCount: 0 })
        })

        const afterCommit = sinon.spy()
        const afterRollback = sinon.spy()
        dataSource.subscribers.push({
            afterTransactionCommit: afterCommit,
            afterTransactionRollback: afterRollback,
        })

        const queryRunner = dataSource.createQueryRunner()
        try {
            await queryRunner.startTransaction()

            await expect(queryRunner.commitTransaction()).to.be.rejectedWith(
                QueryFailedError,
            )
            expect(queryRunner.isTransactionActive).to.be.false
            expect(afterCommit.called).to.be.false
            expect(afterRollback.calledOnce).to.be.true
        } finally {
            await queryRunner.release()
        }
    })

    it("rejects dataSource.transaction when caught statement error aborts the transaction before COMMIT", async () => {
        pgQuery.callsFake((sql: string) => {
            if (sql === "SELECT bad") {
                return Promise.reject(
                    new Error("duplicate key value violates unique constraint"),
                )
            }
            if (sql === "COMMIT") {
                return Promise.resolve({
                    command: "ROLLBACK",
                    rows: [],
                    rowCount: null,
                })
            }
            return Promise.resolve({ command: sql, rows: [], rowCount: 0 })
        })

        const afterCommit = sinon.spy()
        const afterRollback = sinon.spy()
        dataSource.subscribers.push({
            afterTransactionCommit: afterCommit,
            afterTransactionRollback: afterRollback,
        })

        await expect(
            dataSource.transaction(async (manager) => {
                await manager.query("INSERT INTO item VALUES ('kept')")
                try {
                    await manager.query("SELECT bad")
                } catch {
                    // application caught error, leaving transaction aborted
                }
            }),
        ).to.be.rejectedWith(QueryFailedError)

        const executedSql = pgQuery.args.map((call) => call[0])
        expect(executedSql).to.deep.equal([
            "START TRANSACTION",
            "INSERT INTO item VALUES ('kept')",
            "SELECT bad",
            "COMMIT",
        ])
        expect(afterCommit.called).to.be.false
        expect(afterRollback.calledOnce).to.be.true
        expect(releaseConnection.calledOnce).to.be.true
    })

    it("commits normally when COMMIT returns COMMIT even if afterQuery runs another query", async () => {
        pgQuery.callsFake((sql: string) => {
            if (sql === "COMMIT") {
                return Promise.resolve({
                    command: "COMMIT",
                    rows: [],
                    rowCount: null,
                })
            }
            if (sql === "SELECT 1") {
                return Promise.resolve({
                    command: "ROLLBACK",
                    rows: [],
                    rowCount: 0,
                })
            }
            return Promise.resolve({ command: sql, rows: [], rowCount: 0 })
        })

        const afterCommit = sinon.spy()
        const afterRollback = sinon.spy()
        const queryRunner = dataSource.createQueryRunner()
        dataSource.subscribers.push({
            afterTransactionCommit: afterCommit,
            afterTransactionRollback: afterRollback,
            afterQuery: async (event) => {
                if (event.query === "COMMIT") {
                    await queryRunner.query("SELECT 1")
                }
            },
        })

        await queryRunner.startTransaction()
        try {
            await queryRunner.commitTransaction()

            expect(queryRunner.isTransactionActive).to.be.false
            expect(afterCommit.calledOnce).to.be.true
            expect(afterRollback.called).to.be.false
        } finally {
            await queryRunner.release()
        }
    })

    it("keeps per-commit command isolated when an overlapping commit resolves during afterQuery", async () => {
        let commitCalls = 0
        let releaseDelayedCommit: (() => void) | undefined
        pgQuery.callsFake((sql: string) => {
            if (sql === "COMMIT") {
                commitCalls += 1
                return Promise.resolve({
                    command: commitCalls === 1 ? "ROLLBACK" : "COMMIT",
                    rows: [],
                    rowCount: null,
                })
            }
            return Promise.resolve({ command: sql, rows: [], rowCount: 0 })
        })

        const queryRunner = dataSource.createQueryRunner()
        dataSource.subscribers.push({
            afterQuery: async (event) => {
                if (
                    event.query === "COMMIT" &&
                    event.rawResults?.command === "ROLLBACK"
                ) {
                    await new Promise<void>((resolve) => {
                        releaseDelayedCommit = resolve
                    })
                }
            },
        })

        await queryRunner.startTransaction()
        try {
            const firstCommit = queryRunner.commitTransaction()
            await Promise.resolve()
            await queryRunner.commitTransaction()
            releaseDelayedCommit?.()
            await expect(firstCommit).to.be.rejectedWith(QueryFailedError)
        } finally {
            await queryRunner.release()
        }
    })

    it("still commits outer transaction after savepoint rollback recovery", async () => {
        pgQuery.callsFake((sql: string) => {
            if (sql === "SELECT bad") {
                return Promise.reject(new Error("duplicate key"))
            }
            if (sql === "COMMIT") {
                return Promise.resolve({
                    command: "COMMIT",
                    rows: [],
                    rowCount: null,
                })
            }
            return Promise.resolve({ command: sql, rows: [], rowCount: 0 })
        })

        const afterCommit = sinon.spy()
        const afterRollback = sinon.spy()
        dataSource.subscribers.push({
            afterTransactionCommit: afterCommit,
            afterTransactionRollback: afterRollback,
        })

        await dataSource.transaction(async (manager) => {
            await manager.query("INSERT INTO item VALUES ('kept')")
            try {
                await manager.transaction(async (nestedManager) => {
                    await nestedManager.query("SELECT bad")
                })
            } catch {
                // savepoint rolled back; outer transaction remains valid
            }
        })

        expect(afterRollback.calledOnce).to.be.true
        expect(afterCommit.calledOnce).to.be.true
    })
})
