import "../../../utils/test-setup"
import { expect } from "chai"
import sinon from "sinon"
import { DataSource } from "../../../../src"
import type { MongoDriver } from "../../../../src/driver/mongodb/MongoDriver"
import type { MongoDataSourceOptions } from "../../../../src/driver/mongodb/MongoDataSourceOptions"
import type { CommandStartedEvent } from "../../../../src/driver/mongodb/typings"
import { DateUtils } from "../../../../src/util/DateUtils"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Message } from "./entity/Message"

function startedEvent(requestId: number) {
    return {
        requestId,
        databaseName: "test",
        commandName: "find",
        command: { find: "message", filter: {} },
        address: "localhost:27017",
        serverConnectionId: null,
        hasServiceId: false,
    } satisfies CommandStartedEvent
}

function recordingLogger() {
    return {
        logQuery: sinon.spy(),
        logQueryError: sinon.spy(),
        logQuerySlow: sinon.spy(),
        logSchemaBuild: sinon.spy(),
        logMigration: sinon.spy(),
        log: sinon.spy(),
    }
}

describe("mongodb > logging > command monitoring", () => {
    let dataSources: DataSource[]
    before(async function () {
        dataSources = await createTestingConnections({
            entities: [Message],
            enabledDrivers: ["mongodb"],
            logging: true,
        })
        if (!dataSources.length) this.skip()
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    afterEach(() => sinon.restore())
    after(() => closeTestingConnections(dataSources))

    for (const [asynchronous, diagnosticThrows] of [
        [false, false],
        [false, true],
        [true, false],
    ] as const) {
        it(`should preserve database outcomes when logging ${asynchronous ? "rejects" : "throws"}${diagnosticThrows ? " and the diagnostic also throws" : ""}`, async () => {
            const diagnostic = sinon.stub(console, "warn")
            if (diagnosticThrows)
                diagnostic.throws(new Error("Diagnostic failed"))
            for (const dataSource of dataSources) {
                const queryLog = sinon.stub(dataSource.logger, "logQuery")
                const errorLog = sinon.stub(dataSource.logger, "logQueryError")
                if (asynchronous) {
                    queryLog.rejects(new Error("Query logger failed"))
                    errorLog.rejects(new Error("Error logger failed"))
                } else {
                    queryLog.throws(new Error("Query logger failed"))
                    errorLog.throws(new Error("Error logger failed"))
                }
                const repository = dataSource.getMongoRepository(Message)

                const inserted = await repository.insertOne({
                    text: "Stored despite logger failure",
                })
                expect(
                    await repository.findOneBy({
                        text: "Stored despite logger failure",
                    }),
                ).not.to.be.null
                await expect(
                    repository.insertOne({
                        _id: inserted.insertedId,
                        text: "Duplicate",
                    }),
                ).to.be.rejectedWith(/duplicate key/)
                await expect(
                    repository.createCursor({ $invalid: true }).toArray(),
                ).to.be.rejectedWith(/unknown top level operator/)
                expect(diagnostic.called).to.be.true
            }
        })
    }

    it("should exclude query logging time and isolate slow logger failures", () => {
        let clock = 0
        sinon.stub(DateUtils, "performanceNow").callsFake(() => clock)
        sinon.stub(console, "warn")
        for (const dataSource of dataSources) {
            const previousLimit = dataSource.options.maxQueryExecutionTime
            dataSource.setOptions({ maxQueryExecutionTime: 10 })
            try {
                sinon.stub(dataSource.logger, "logQuery").callsFake(() => {
                    clock += 50
                })
                const slow = sinon
                    .stub(dataSource.logger, "logQuerySlow")
                    .throws(new Error("Slow logger failed"))
                const client = (dataSource.driver as MongoDriver).queryRunner!
                    .databaseConnection
                const first = startedEvent(-1)
                client.emit("commandStarted", first)
                expect(() =>
                    client.emit("commandSucceeded", {
                        ...first,
                        duration: 55,
                        reply: {},
                    }),
                ).not.to.throw()
                expect(slow.called).to.be.false

                const second = startedEvent(-2)
                client.emit("commandStarted", second)
                expect(() =>
                    client.emit("commandSucceeded", {
                        ...second,
                        duration: 100,
                        reply: {},
                    }),
                ).not.to.throw()
                expect(slow.calledOnce).to.be.true
                expect(slow.firstCall.args[0]).to.equal(50)

                const third = startedEvent(-3)
                client.emit("commandStarted", third)
                client.emit("commandSucceeded", {
                    ...third,
                    duration: 1,
                    reply: {},
                })
                expect(slow.calledOnce).to.be.true
            } finally {
                dataSource.setOptions({ maxQueryExecutionTime: previousLimit })
            }
        }
    })

    for (const failure of ["command", "write", "write concern"] as const) {
        it(`should report slow ${failure} failures with only slow logging enabled`, () => {
            sinon.stub(DateUtils, "performanceNow").returns(0)
            for (const dataSource of dataSources) {
                const previousLogging = dataSource.options.logging
                const previousLimit = dataSource.options.maxQueryExecutionTime
                dataSource.setOptions({
                    logging: [],
                    maxQueryExecutionTime: 10,
                })
                try {
                    const slow = sinon.stub(dataSource.logger, "logQuerySlow")
                    const error = sinon.spy(dataSource.logger, "logQueryError")
                    const client = (dataSource.driver as MongoDriver)
                        .queryRunner!.databaseConnection
                    const started = startedEvent(-1)
                    client.emit("commandStarted", started)
                    if (failure === "command") {
                        client.emit("commandFailed", {
                            ...started,
                            duration: 20,
                            failure: new Error("Server failure"),
                        })
                    } else {
                        const reply =
                            failure === "write"
                                ? { writeErrors: [{ errmsg: "Write failed" }] }
                                : {
                                      writeConcernError: {
                                          errmsg: "Write concern failed",
                                      },
                                  }
                        client.emit("commandSucceeded", {
                            ...started,
                            duration: 20,
                            reply,
                        })
                    }
                    expect(slow.calledOnce).to.be.true
                    expect(slow.firstCall.args[0]).to.equal(20)
                    expect(error.calledOnce).to.be.true
                } finally {
                    dataSource.setOptions({
                        logging: previousLogging,
                        maxQueryExecutionTime: previousLimit,
                    })
                }
            }
        })
    }

    it("should use replacement loggers without installing duplicate listeners", async () => {
        for (const dataSource of dataSources) {
            const previousLogger = dataSource.options.logger
            const previousLogging = dataSource.options.logging
            const client = (dataSource.driver as MongoDriver).queryRunner!
                .databaseConnection
            const listenerCount = client.listenerCount("commandStarted")
            try {
                const first = recordingLogger()
                dataSource.setOptions({ logger: first })
                await dataSource
                    .getMongoRepository(Message)
                    .insertOne({ text: "First logger" })
                expect(first.logQuery.calledOnce).to.be.true

                const second = recordingLogger()
                dataSource.setOptions({ logger: second })
                await dataSource
                    .getMongoRepository(Message)
                    .insertOne({ text: "Second logger" })
                expect(first.logQuery.calledOnce).to.be.true
                expect(second.logQuery.calledOnce).to.be.true
                expect(client.listenerCount("commandStarted")).to.equal(
                    listenerCount,
                )
            } finally {
                dataSource.setOptions({
                    logger: previousLogger,
                    logging: previousLogging,
                })
            }
        }
    })

    it("should preserve explicit monitoring and enable live logging on an already monitored client", async () => {
        for (const source of dataSources) {
            const dataSource = new DataSource({
                ...(source.options as MongoDataSourceOptions),
                logging: false,
                monitorCommands: true,
                dropSchema: false,
                synchronize: false,
            })
            await dataSource.initialize()
            try {
                const client = (dataSource.driver as MongoDriver).queryRunner!
                    .databaseConnection
                const native = sinon.spy()
                client.on("commandStarted", native)
                const listenerCount = client.listenerCount("commandStarted")
                await dataSource
                    .getMongoRepository(Message)
                    .insertOne({ text: "Native monitoring" })

                const logger = recordingLogger()
                dataSource.setOptions({ logger })
                await dataSource
                    .getMongoRepository(Message)
                    .insertOne({ text: "Live logger" })
                expect(client.options.monitorCommands).to.be.true
                expect(native.calledTwice).to.be.true
                expect(logger.logQuery.calledOnce).to.be.true
                expect(client.listenerCount("commandStarted")).to.equal(
                    listenerCount,
                )
            } finally {
                await dataSource.destroy()
            }
        }
    })

    it("should enable newly requested monitoring after reconnecting", async () => {
        for (const source of dataSources) {
            const dataSource = new DataSource({
                ...source.options,
                logging: false,
                dropSchema: false,
                synchronize: false,
            })
            await dataSource.initialize()
            try {
                dataSource.setOptions({ logging: true })
                const log = sinon.spy(dataSource.logger, "logQuery")
                await dataSource
                    .getMongoRepository(Message)
                    .insertOne({ text: "Before reconnect" })
                expect(log.called).to.be.false

                await dataSource.destroy()
                await dataSource.initialize()
                await dataSource
                    .getMongoRepository(Message)
                    .insertOne({ text: "After reconnect" })
                expect(log.calledOnce).to.be.true
            } finally {
                if (dataSource.isInitialized) await dataSource.destroy()
            }
        }
    })
})
