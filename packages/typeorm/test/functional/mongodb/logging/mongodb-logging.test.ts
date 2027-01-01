import "../../../utils/test-setup"
import { expect } from "chai"
import sinon from "sinon"
import { DataSource } from "../../../../src"
import type { MongoDriver } from "../../../../src/driver/mongodb/MongoDriver"
import type { CommandStartedEvent } from "../../../../src/driver/mongodb/typings"
import { DateUtils } from "../../../../src/util/DateUtils"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Message } from "./entity/Message"

describe("mongodb > logging", () => {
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

    it("should log insert, find, update and delete commands with logging: true", async () => {
        for (const dataSource of dataSources) {
            const log = sinon.spy(dataSource.logger, "logQuery")
            const repository = dataSource.getMongoRepository(Message)

            await repository.insertOne({ text: "First message" })
            await repository.find({ where: { text: "First message" } })
            await repository.updateOne(
                { text: "First message" },
                { $set: { text: "Updated message" } },
            )
            await repository.deleteOne({ text: "Updated message" })

            for (const command of ["insert", "find", "update", "delete"]) {
                const call = log
                    .getCalls()
                    .find((call) => call.args[0].endsWith(`.${command}`))
                expect(call, `${command} should be logged`).not.to.be.undefined
                expect(call!.args[1]).to.have.property(command, "message")
                expect(call!.args[2]).to.equal(
                    (dataSource.driver as MongoDriver).queryRunner,
                )
            }
        }
    })

    it("should log a cursor when it executes rather than when it is created", async () => {
        for (const dataSource of dataSources) {
            const log = sinon.spy(dataSource.logger, "logQuery")
            const cursor = dataSource
                .getMongoRepository(Message)
                .createCursor({ text: "First message" })
            expect(log.called).to.be.false

            await cursor.toArray()

            expect(log.calledOnce).to.be.true
            expect(log.firstCall.args[1])
                .to.have.property("filter")
                .that.deep.equals({ text: "First message" })
        }
    })

    it("should log failed server commands with their original parameters", async () => {
        for (const dataSource of dataSources) {
            const log = sinon.spy(dataSource.logger, "logQueryError")

            await expect(
                dataSource
                    .getMongoRepository(Message)
                    .createCursor({ $invalid: true })
                    .toArray(),
            ).to.be.rejected

            expect(log.calledOnce).to.be.true
            expect(log.firstCall.args[1]).to.match(/\.find$/)
            expect(log.firstCall.args[2])
                .to.have.property("filter")
                .that.deep.equals({ $invalid: true })
        }
    })

    it("should log write errors in successful command responses", async () => {
        for (const dataSource of dataSources) {
            const repository = dataSource.getMongoRepository(Message)
            const inserted = await repository.insertOne({
                text: "First message",
            })
            const log = sinon.spy(dataSource.logger, "logQueryError")

            await expect(
                repository.insertOne({
                    _id: inserted.insertedId,
                    text: "Duplicate",
                }),
            ).to.be.rejected

            expect(log.calledOnce).to.be.true
            expect(log.firstCall.args[1]).to.match(/\.insert$/)
            expect(String(log.firstCall.args[0])).to.include("duplicate key")
        }
    })

    for (const logging of [false, ["error"], [], ["schema"]] as const) {
        it(`should respect logging: ${JSON.stringify(logging)}`, async () => {
            for (const source of dataSources) {
                const dataSource = new DataSource({
                    ...source.options,
                    logging: logging === false ? false : [...logging],
                    dropSchema: false,
                    synchronize: false,
                })
                await dataSource.initialize()
                try {
                    const output = sinon.stub(console, "log")
                    const repository = dataSource.getMongoRepository(Message)

                    await repository.insertOne({
                        text: "Query should be silent",
                    })
                    expect(output.called).to.be.false

                    await expect(
                        repository.createCursor({ $invalid: true }).toArray(),
                    ).to.be.rejected
                    const errorsEnabled =
                        logging !== false &&
                        logging.some((level) => level === "error")
                    expect(output.called).to.equal(errorsEnabled)
                    expect(
                        (dataSource.driver as MongoDriver).queryRunner!
                            .databaseConnection.options.monitorCommands,
                    ).to.equal(errorsEnabled)
                    output.restore()
                } finally {
                    await dataSource.destroy()
                }
            }
        })
    }

    it("should forward commands to custom loggers without requiring logging: true", async () => {
        for (const source of dataSources) {
            const logger = {
                logQuery: sinon.spy(),
                logQueryError: sinon.spy(),
                logQuerySlow: sinon.spy(),
                logSchemaBuild: sinon.spy(),
                logMigration: sinon.spy(),
                log: sinon.spy(),
            }
            const dataSource = new DataSource({
                ...source.options,
                logging: false,
                logger,
                dropSchema: false,
                synchronize: false,
            })
            await dataSource.initialize()
            try {
                await dataSource
                    .getMongoRepository(Message)
                    .insertOne({ text: "Custom logger" })

                expect(logger.logQuery.calledOnce).to.be.true
                expect(logger.logQuery.firstCall.args[1]).to.have.property(
                    "insert",
                    "message",
                )
            } finally {
                await dataSource.destroy()
            }
        }
    })

    it("should match slow command events to their parameters and clear completed requests", async () => {
        sinon.stub(DateUtils, "performanceNow").returns(0)
        for (const source of dataSources) {
            const dataSource = new DataSource({
                ...source.options,
                logging: false,
                maxQueryExecutionTime: 10,
                dropSchema: false,
                synchronize: false,
            })
            await dataSource.initialize()
            try {
                const slow = sinon.stub(dataSource.logger, "logQuerySlow")
                const client = (dataSource.driver as MongoDriver).queryRunner!
                    .databaseConnection
                const first = {
                    requestId: -1,
                    databaseName: "test",
                    commandName: "find",
                    command: { find: "message", filter: { text: "First" } },
                    address: "localhost:27017",
                    serverConnectionId: null,
                    hasServiceId: false,
                } satisfies CommandStartedEvent
                const second = {
                    ...first,
                    requestId: -2,
                    command: { find: "message", filter: { text: "Second" } },
                }

                client.emit("commandStarted", first)
                client.emit("commandStarted", second)
                client.emit("commandSucceeded", {
                    ...second,
                    duration: 11,
                    reply: {},
                })
                client.emit("commandSucceeded", {
                    ...first,
                    duration: 10,
                    reply: {},
                })
                client.emit("commandSucceeded", {
                    ...second,
                    duration: 100,
                    reply: {},
                })

                expect(slow.calledOnce).to.be.true
                expect(slow.firstCall.args[0]).to.equal(11)
                expect(slow.firstCall.args[1]).to.equal("test.find")
                expect(slow.firstCall.args[2]).to.equal(second.command)
            } finally {
                await dataSource.destroy()
            }
        }
    })
})
