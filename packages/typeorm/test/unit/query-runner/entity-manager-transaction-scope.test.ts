import { expect } from "chai"
import sinon from "sinon"
import { DataSource } from "../../../src/data-source/DataSource"
import type { EntityManager } from "../../../src/entity-manager/EntityManager"
import { SqljsEntityManager } from "../../../src/entity-manager/SqljsEntityManager"
import { TransactionScopeChangedError } from "../../../src/error/TransactionScopeChangedError"
import { QueryLock } from "../../../src/query-runner/QueryLock"

// Regression for https://github.com/typeorm/typeorm/issues/12645
describe("EntityManager > transaction scope barrier", () => {
    afterEach(() => sinon.restore())

    it("should acquire QueryLock waiters in strict FIFO order via tail chaining without Promise.all", async () => {
        const lock = new QueryLock()
        const promiseAllSpy = sinon.spy(Promise, "all")
        const acquired: number[] = []
        const releases: (() => void)[] = []

        const firstRelease = await lock.acquire()
        acquired.push(1)

        const waiterCount = 50
        const waiters: Promise<void>[] = []
        for (let i = 2; i <= waiterCount; i++) {
            waiters.push(
                lock.acquire().then((release) => {
                    acquired.push(i)
                    releases.push(release)
                }),
            )
        }

        await Promise.resolve()
        expect(acquired).to.deep.equal([1])

        // Releasing twice should remain idempotent and not disrupt queued waiters
        firstRelease()
        firstRelease()

        for (let i = 0; i < waiters.length; i++) {
            await waiters[i]
            expect(acquired).to.have.lengthOf(i + 2)
            expect(acquired[i + 1]).to.equal(i + 2)
            releases.shift()!()
        }

        expect(promiseAllSpy.callCount).to.equal(0)

        const afterIdle = await lock.acquire()
        afterIdle()
    })

    it("should bar queries racing between rollbackTransaction() and release()", async () => {
        const dataSource = new DataSource({ type: "postgres" })
        const queryRunner = dataSource.createQueryRunner()
        const executedSql: string[] = []

        sinon.stub(queryRunner, "query").callsFake((sql: string) => {
            executedSql.push(sql)
            return Promise.resolve([])
        })
        const streamStub = sinon
            .stub(queryRunner, "stream")
            .rejects(new Error("underlying stream should not be called"))
        sinon.stub(dataSource, "createQueryRunner").returns(queryRunner)

        let capturedManager: EntityManager | undefined
        let racingQueryPromise: Promise<unknown> | undefined
        let racingStreamPromise: Promise<unknown> | undefined

        const originalRelease = queryRunner.release.bind(queryRunner)
        sinon.stub(queryRunner, "release").callsFake(async () => {
            expect(queryRunner.isReleased).to.equal(false)
            racingQueryPromise = capturedManager!.query(
                "INSERT INTO leaked VALUES (1)",
            )
            racingStreamPromise = capturedManager!.queryRunner!.stream(
                "SELECT * FROM leaked",
            )
            await expect(racingQueryPromise).to.be.rejectedWith(
                TransactionScopeChangedError,
            )
            await expect(racingStreamPromise).to.be.rejectedWith(
                TransactionScopeChangedError,
            )
            return originalRelease()
        })

        const failure = new Error("transaction failed")
        await expect(
            dataSource.manager.transaction(async (entityManager) => {
                capturedManager = entityManager
                await entityManager.query("INSERT INTO items VALUES (1)")
                throw failure
            }),
        ).to.be.rejectedWith(failure)

        expect(executedSql).to.deep.equal([
            "START TRANSACTION",
            "INSERT INTO items VALUES (1)",
            "ROLLBACK",
        ])
        expect(streamStub.callCount).to.equal(0)
        expect(queryRunner.isReleased).to.equal(true)
    })

    it("should bar a query queued behind an in-flight query when rollback starts", async () => {
        const dataSource = new DataSource({ type: "postgres" })
        const queryRunner = dataSource.createQueryRunner()
        const executedSql: string[] = []

        let inFlightStarted!: () => void
        const inFlightStartedPromise = new Promise<void>((resolve) => {
            inFlightStarted = resolve
        })
        let finishInFlight!: () => void
        const inFlightPromise = new Promise<void>((resolve) => {
            finishInFlight = resolve
        })

        sinon.stub(queryRunner, "query").callsFake(async (sql: string) => {
            executedSql.push(sql)
            if (sql === "SELECT 1") {
                inFlightStarted()
                await inFlightPromise
            }
            return []
        })
        const rollbackSpy = sinon.spy(queryRunner, "rollbackTransaction")
        sinon.stub(dataSource, "createQueryRunner").returns(queryRunner)

        let queuedQuery!: Promise<unknown>
        let inFlightQuery!: Promise<unknown>
        const failure = new Error("abort transaction")

        const txPromise = dataSource.manager.transaction(
            async (entityManager) => {
                inFlightQuery = entityManager.query("SELECT 1")
                await inFlightStartedPromise

                // Queued behind in-flight SELECT 1 on the transaction QueryLock
                queuedQuery = entityManager.query(
                    "INSERT INTO queued VALUES (1)",
                )
                throw failure
            },
        )

        // Rollback must wait for the in-flight query to drain before running
        await new Promise((resolve) => setImmediate(resolve))
        expect(rollbackSpy.callCount).to.equal(0)
        expect(executedSql).to.deep.equal(["START TRANSACTION", "SELECT 1"])

        finishInFlight()

        await expect(txPromise).to.be.rejectedWith(failure)
        await expect(inFlightQuery).to.eventually.deep.equal([])
        await expect(queuedQuery).to.be.rejectedWith(
            TransactionScopeChangedError,
        )
        expect(rollbackSpy.callCount).to.equal(1)
        expect(executedSql).to.deep.equal([
            "START TRANSACTION",
            "SELECT 1",
            "ROLLBACK",
        ])
    })

    it("should allow commitTransaction, rollbackTransaction, and AfterTransactionCommit subscribers", async () => {
        const dataSource = new DataSource({ type: "postgres" })
        const queryRunner = dataSource.createQueryRunner()
        const executedSql: string[] = []

        sinon.stub(queryRunner, "query").callsFake((sql: string) => {
            executedSql.push(sql)
            return Promise.resolve([])
        })
        sinon.stub(dataSource, "createQueryRunner").returns(queryRunner)

        dataSource.subscribers.push({
            async afterTransactionCommit(event) {
                await event.manager.query("SELECT 'after-commit'")
            },
        })

        let capturedManager: EntityManager | undefined
        const result = await dataSource.manager.transaction(
            async (entityManager) => {
                capturedManager = entityManager
                await entityManager.query("INSERT INTO items VALUES (1)")
                return "ok"
            },
        )

        expect(result).to.equal("ok")
        expect(executedSql).to.deep.equal([
            "START TRANSACTION",
            "INSERT INTO items VALUES (1)",
            "COMMIT",
            "SELECT 'after-commit'",
        ])
        await expect(
            capturedManager!.queryRunner!.query("INSERT INTO late VALUES (1)"),
        ).to.be.rejectedWith(TransactionScopeChangedError)
    })

    it("should not mutate caller queryRunner when using a runner-bound EntityManager", async () => {
        const dataSource = new DataSource({ type: "postgres" })
        const queryRunner = dataSource.createQueryRunner()
        const executedSql: string[] = []

        sinon.stub(queryRunner, "query").callsFake((sql: string) => {
            executedSql.push(sql)
            return Promise.resolve([])
        })
        const releaseSpy = sinon.spy(queryRunner, "release")

        const runnerManager = queryRunner.manager
        let scopedManager: EntityManager | undefined

        await runnerManager.transaction(async (entityManager) => {
            scopedManager = entityManager
            expect(queryRunner.manager).to.equal(runnerManager)
            expect(entityManager.queryRunner!.manager).to.equal(entityManager)
            await entityManager.query("INSERT INTO items VALUES (1)")
        })

        expect(queryRunner.manager).to.equal(runnerManager)
        expect(releaseSpy.callCount).to.equal(0)

        await expect(
            scopedManager!.query("INSERT INTO leaked VALUES (1)"),
        ).to.be.rejectedWith(TransactionScopeChangedError)

        await runnerManager.query("SELECT 'caller-still-works'")

        expect(executedSql).to.deep.equal([
            "START TRANSACTION",
            "INSERT INTO items VALUES (1)",
            "COMMIT",
            "SELECT 'caller-still-works'",
        ])
    })

    it("should isolate nested transaction scopes without affecting outer transaction", async () => {
        const dataSource = new DataSource({ type: "postgres" })
        const queryRunner = dataSource.createQueryRunner()
        const executedSql: string[] = []

        sinon.stub(queryRunner, "query").callsFake((sql: string) => {
            executedSql.push(sql)
            return Promise.resolve([])
        })
        sinon.stub(dataSource, "createQueryRunner").returns(queryRunner)

        let innerManager: EntityManager | undefined

        await dataSource.manager.transaction(async (outerManager) => {
            await outerManager.query("INSERT INTO outer_items VALUES (1)")

            await expect(
                outerManager.transaction(async (nestedManager) => {
                    innerManager = nestedManager
                    await nestedManager.query(
                        "INSERT INTO inner_items VALUES (1)",
                    )
                    throw new Error("inner failure")
                }),
            ).to.be.rejectedWith("inner failure")

            await expect(
                innerManager!.query("INSERT INTO leaked_inner VALUES (1)"),
            ).to.be.rejectedWith(TransactionScopeChangedError)

            await outerManager.query("INSERT INTO outer_items VALUES (2)")
        })

        expect(executedSql).to.deep.equal([
            "START TRANSACTION",
            "INSERT INTO outer_items VALUES (1)",
            "SAVEPOINT typeorm_1",
            "INSERT INTO inner_items VALUES (1)",
            "ROLLBACK TO SAVEPOINT typeorm_1",
            "INSERT INTO outer_items VALUES (2)",
            "COMMIT",
        ])
    })

    it("should preserve driver-specific EntityManager subtypes via createEntityManager", async () => {
        const dataSource = new DataSource({ type: "sqljs" })
        const createEntityManagerSpy = sinon.spy(
            dataSource,
            "createEntityManager",
        )

        await dataSource.initialize()
        try {
            const exported = await dataSource.transaction(
                async (entityManager) => {
                    expect(entityManager).to.be.instanceOf(SqljsEntityManager)
                    const sqljsManager = entityManager as SqljsEntityManager
                    await sqljsManager.query("SELECT 1")
                    return sqljsManager.exportDatabase()
                },
            )

            expect(createEntityManagerSpy.callCount).to.be.greaterThan(0)
            expect(exported).to.be.instanceOf(Uint8Array)
        } finally {
            await dataSource.destroy()
        }
    })
})
