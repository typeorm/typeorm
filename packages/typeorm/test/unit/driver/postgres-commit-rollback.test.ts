import { expect } from "chai"
import sinon from "sinon"
import { DataSource } from "../../../src/data-source/DataSource"
import type { PostgresDriver } from "../../../src/driver/postgres/PostgresDriver"

describe("Postgres commit command tag", () => {
    let dataSource: DataSource
    let connectionQuery: sinon.SinonStub
    let afterTransactionCommit: sinon.SinonSpy
    let afterTransactionRollback: sinon.SinonSpy

    beforeEach(() => {
        dataSource = new DataSource({ type: "postgres", host: "localhost" })
        const driver = dataSource.driver as PostgresDriver
        connectionQuery = sinon.stub()
        const connection = {
            query: connectionQuery,
            on: sinon.stub(),
            removeListener: sinon.stub(),
        }
        sinon
            .stub(driver, "obtainMasterConnection")
            .resolves([connection, sinon.stub()])
        afterTransactionCommit = sinon.spy()
        afterTransactionRollback = sinon.spy()
        dataSource.subscribers.push({
            afterTransactionCommit,
            afterTransactionRollback,
        })
    })
    afterEach(() => sinon.restore())

    it("broadcasts rollback and throws when COMMIT returns ROLLBACK", async () => {
        connectionQuery.callsFake(async (query: string) => ({
            rows: [],
            rowCount: null,
            command: query === "COMMIT" ? "ROLLBACK" : "BEGIN",
        }))
        const queryRunner = dataSource.createQueryRunner()
        await queryRunner.startTransaction()

        await expect(queryRunner.commitTransaction()).to.be.rejectedWith(
            /command tag ROLLBACK/,
        )
        expect(afterTransactionCommit.called).to.be.false
        expect(afterTransactionRollback.calledOnce).to.be.true
        expect(queryRunner.isTransactionActive).to.be.false
    })

    it("broadcasts commit when COMMIT returns COMMIT", async () => {
        connectionQuery.callsFake(async (query: string) => ({
            rows: [],
            rowCount: null,
            command: query === "COMMIT" ? "COMMIT" : "BEGIN",
        }))
        const queryRunner = dataSource.createQueryRunner()
        await queryRunner.startTransaction()
        await queryRunner.commitTransaction()

        expect(afterTransactionCommit.calledOnce).to.be.true
        expect(afterTransactionRollback.called).to.be.false
        expect(queryRunner.isTransactionActive).to.be.false
    })
})
