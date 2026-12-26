import "reflect-metadata"
import { expect } from "chai"
import { execFileSync } from "node:child_process"
import path from "node:path"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { EventSubscriber } from "../../../../src/decorator/listeners/EventSubscriber"
import type { EntitySubscriberInterface } from "../../../../src/subscriber/EntitySubscriberInterface"
import type { TransactionCommitEvent } from "../../../../src/subscriber/event/TransactionCommitEvent"
import type { TransactionRollbackEvent } from "../../../../src/subscriber/event/TransactionRollbackEvent"
import { Entry } from "./entity/Entry"

function deferred() {
    let resolve!: () => void
    const promise = new Promise<void>((ok) => {
        resolve = ok
    })
    return { promise, resolve }
}

function delay(ms: number) {
    return new Promise<void>((ok) => setTimeout(ok, ms))
}

let onAfterCommit:
    ((event: TransactionCommitEvent) => Promise<void> | void) | undefined
let onAfterRollback:
    ((event: TransactionRollbackEvent) => Promise<void> | void) | undefined

@EventSubscriber()
class Subscriber implements EntitySubscriberInterface {
    async afterTransactionCommit(event: TransactionCommitEvent): Promise<void> {
        await onAfterCommit?.(event)
    }

    async afterTransactionRollback(
        event: TransactionRollbackEvent,
    ): Promise<void> {
        await onAfterRollback?.(event)
    }
}

/**
 * Sqlite drivers share a single connection and query runner, so independent
 * transactions have to wait for each other instead of being treated as nested
 * transactions of the currently active one.
 *
 * @see https://github.com/typeorm/typeorm/issues/13204
 */
describe("transaction > independent transactions", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Entry],
            subscribers: [Subscriber],
            enabledDrivers: ["better-sqlite3", "sqljs"],
        })
    })
    beforeEach(async () => {
        onAfterCommit = undefined
        onAfterRollback = undefined
        await reloadTestingDatabases(dataSources)
    })
    after(() => closeTestingConnections(dataSources))

    async function labelsOf(dataSource: DataSource): Promise<string[]> {
        const entries = await dataSource.getRepository(Entry).find({
            order: { label: "ASC" },
        })
        return entries.map((entry) => entry.label)
    }

    it("should wait for the active transaction and keep its own write when the active transaction rolls back", async () => {
        for (const dataSource of dataSources) {
            const events: string[] = []
            const aInserted = deferred()
            const aCanFinish = deferred()

            const transactionA = dataSource
                .transaction(async (manager) => {
                    events.push("A:start")
                    await manager.save(new Entry("A"))
                    events.push("A:inserted")
                    aInserted.resolve()
                    await aCanFinish.promise
                    throw new Error("Rollback A")
                })
                .then(
                    () => "committed",
                    (error: Error) => error.message,
                )

            await aInserted.promise

            let bStarted = false
            const transactionB = dataSource.transaction(async (manager) => {
                bStarted = true
                events.push("B:start")
                await manager.save(new Entry("B"))
                events.push("B:inserted")
            })

            await delay(100)
            expect(bStarted).to.be.false
            expect(events).to.deep.equal(["A:start", "A:inserted"])

            aCanFinish.resolve()
            expect(await transactionA).to.equal("Rollback A")
            await transactionB

            expect(bStarted).to.be.true
            expect(events).to.deep.equal([
                "A:start",
                "A:inserted",
                "B:start",
                "B:inserted",
            ])
            expect(await labelsOf(dataSource)).to.deep.equal(["B"])
        }
    })

    it("should wait for the active transaction and run independently when the active transaction commits", async () => {
        for (const dataSource of dataSources) {
            const events: string[] = []
            const aInserted = deferred()
            const aCanFinish = deferred()

            const transactionA = dataSource.transaction(async (manager) => {
                events.push("A:start")
                await manager.save(new Entry("A"))
                events.push("A:inserted")
                aInserted.resolve()
                await aCanFinish.promise
                events.push("A:end")
            })

            await aInserted.promise

            let bStarted = false
            const transactionB = dataSource.transaction(async (manager) => {
                bStarted = true
                events.push("B:start")
                await manager.save(new Entry("B"))
                events.push("B:end")
            })

            await delay(100)
            expect(bStarted).to.be.false

            aCanFinish.resolve()
            await Promise.all([transactionA, transactionB])

            expect(bStarted).to.be.true
            expect(events).to.deep.equal([
                "A:start",
                "A:inserted",
                "A:end",
                "B:start",
                "B:end",
            ])
            expect(await labelsOf(dataSource)).to.deep.equal(["A", "B"])
        }
    })

    it("should not affect the active transaction when a waiting transaction fails", async () => {
        for (const dataSource of dataSources) {
            const aInserted = deferred()
            const aCanFinish = deferred()

            const transactionA = dataSource.transaction(async (manager) => {
                await manager.save(new Entry("A"))
                aInserted.resolve()
                await aCanFinish.promise
            })

            await aInserted.promise

            let bStarted = false
            const transactionB = dataSource
                .transaction(async (manager) => {
                    bStarted = true
                    await manager.save(new Entry("B"))
                    throw new Error("Rollback B")
                })
                .then(
                    () => "committed",
                    (error: Error) => error.message,
                )

            await delay(100)
            expect(bStarted).to.be.false

            aCanFinish.resolve()
            await transactionA
            expect(await transactionB).to.equal("Rollback B")
            expect(await labelsOf(dataSource)).to.deep.equal(["A"])

            // the queue must still be usable after a failed transaction
            await dataSource.transaction(async (manager) => {
                await manager.save(new Entry("C"))
            })
            expect(await labelsOf(dataSource)).to.deep.equal(["A", "C"])
        }
    })

    it("should run multiple queued transactions one after another", async () => {
        for (const dataSource of dataSources) {
            const events: string[] = []
            const aInserted = deferred()
            const aCanFinish = deferred()

            const transactionA = dataSource.transaction(async (manager) => {
                events.push("A:start")
                await manager.save(new Entry("A"))
                aInserted.resolve()
                await aCanFinish.promise
                events.push("A:end")
            })

            await aInserted.promise

            const transactionB = dataSource.transaction(async (manager) => {
                events.push("B:start")
                await manager.save(new Entry("B"))
                events.push("B:end")
            })
            const transactionC = dataSource.transaction(async (manager) => {
                events.push("C:start")
                await manager.save(new Entry("C"))
                events.push("C:end")
            })

            await delay(100)
            expect(events).to.deep.equal(["A:start"])

            aCanFinish.resolve()
            await Promise.all([transactionA, transactionB, transactionC])

            expect(events).to.deep.equal([
                "A:start",
                "A:end",
                "B:start",
                "B:end",
                "C:start",
                "C:end",
            ])
            expect(await labelsOf(dataSource)).to.deep.equal(["A", "B", "C"])
        }
    })

    it("should keep using savepoints for nested transactions", async () => {
        for (const dataSource of dataSources) {
            await dataSource.transaction(async (manager) => {
                await manager.save(new Entry("outer"))

                let nestedError: Error | undefined
                try {
                    await manager.transaction(async (nested) => {
                        await nested.save(new Entry("nested-rollback"))
                        throw new Error("Rollback nested")
                    })
                } catch (error) {
                    nestedError = error as Error
                }
                expect(nestedError?.message).to.equal("Rollback nested")

                await manager.transaction(async (nested) => {
                    await nested.save(new Entry("nested-commit"))
                })
            })

            expect(await labelsOf(dataSource)).to.deep.equal([
                "nested-commit",
                "outer",
            ])
        }
    })

    it("should keep awaited dataSource.transaction() calls inside a callback nested", async () => {
        for (const dataSource of dataSources) {
            await dataSource.transaction(async (manager) => {
                await manager.save(new Entry("outer"))

                let nestedError: Error | undefined
                try {
                    await dataSource.transaction(async (nested) => {
                        await nested.save(new Entry("nested-rollback"))
                        throw new Error("Rollback nested")
                    })
                } catch (error) {
                    nestedError = error as Error
                }
                expect(nestedError?.message).to.equal("Rollback nested")

                await dataSource.manager.transaction(async (nested) => {
                    await nested.save(new Entry("nested-commit"))
                })
            })

            expect(await labelsOf(dataSource)).to.deep.equal([
                "nested-commit",
                "outer",
            ])
        }
    })

    it("should not deadlock when a subscriber starts a transaction after commit", async () => {
        for (const dataSource of dataSources) {
            const events: string[] = []
            onAfterCommit = async (event) => {
                onAfterCommit = undefined
                events.push("subscriber:start")
                await event.manager.transaction(async (manager) => {
                    await manager.save(new Entry("subscriber-commit"))
                })
                events.push("subscriber:end")
            }

            await dataSource.transaction(async (manager) => {
                await manager.save(new Entry("A"))
            })

            expect(events).to.deep.equal(["subscriber:start", "subscriber:end"])
            expect(await labelsOf(dataSource)).to.deep.equal([
                "A",
                "subscriber-commit",
            ])

            // the lock has to be released for the following transactions
            await dataSource.transaction(async (manager) => {
                await manager.save(new Entry("C"))
            })
            expect(await labelsOf(dataSource)).to.deep.equal([
                "A",
                "C",
                "subscriber-commit",
            ])
        }
    })

    it("should not deadlock when a subscriber starts a transaction after rollback", async () => {
        for (const dataSource of dataSources) {
            const events: string[] = []
            onAfterRollback = async (event) => {
                onAfterRollback = undefined
                events.push("subscriber:start")
                await event.manager.transaction(async (manager) => {
                    await manager.save(new Entry("subscriber-rollback"))
                })
                events.push("subscriber:end")
            }

            let message: string | undefined
            try {
                await dataSource.transaction(async (manager) => {
                    await manager.save(new Entry("A"))
                    throw new Error("Rollback A")
                })
            } catch (error) {
                message = (error as Error).message
            }
            expect(message).to.equal("Rollback A")

            expect(events).to.deep.equal(["subscriber:start", "subscriber:end"])
            expect(await labelsOf(dataSource)).to.deep.equal([
                "subscriber-rollback",
            ])

            // the lock has to be released for the following transactions
            await dataSource.transaction(async (manager) => {
                await manager.save(new Entry("C"))
            })
            expect(await labelsOf(dataSource)).to.deep.equal([
                "C",
                "subscriber-rollback",
            ])
        }
    })

    it("should fall back to the regular handling without async context tracking", () => {
        const src = path.resolve(__dirname, "../../../../src")
        const script = [
            `const { PlatformTools } = require(${JSON.stringify(path.join(src, "platform/PlatformTools.js"))})`,
            `const originalLoad = PlatformTools.load`,
            `PlatformTools.load = function (name) {`,
            `    if (name === "async_hooks") throw new TypeError("async_hooks is not available")`,
            `    return originalLoad.call(this, name)`,
            `}`,
            `const { DataSource } = require(${JSON.stringify(path.join(src, "index.js"))})`,
            `;(async () => {`,
            `    const dataSource = new DataSource({ type: "better-sqlite3", database: ":memory:" })`,
            `    await dataSource.initialize()`,
            `    await dataSource.query("CREATE TABLE entry (label TEXT PRIMARY KEY)")`,
            `    await dataSource.transaction(async (manager) => {`,
            `        await manager.query("INSERT INTO entry (label) VALUES ('outer')")`,
            `        await manager.transaction(async (nested) => {`,
            `            await nested.query("INSERT INTO entry (label) VALUES ('nested')")`,
            `        })`,
            `        await dataSource.transaction(async (nested) => {`,
            `            await nested.query("INSERT INTO entry (label) VALUES ('nested-ds')")`,
            `        })`,
            `    })`,
            `    const rows = await dataSource.query("SELECT label FROM entry ORDER BY label")`,
            `    await dataSource.destroy()`,
            `    if (rows.length !== 3) throw new Error("unexpected rows: " + JSON.stringify(rows))`,
            `})().catch((error) => { console.error(error); process.exit(1) })`,
        ].join("\n")

        execFileSync(process.execPath, ["-e", script], { stdio: "pipe" })
    })
})
