import { expect } from "chai"
import "reflect-metadata"
import sinon from "sinon"
import type { DataSource } from "../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Author } from "./entity/Author"
import { Post } from "./entity/Post"
import { AddNickname1700000000000 } from "./migration/1700000000000-AddNickname"

// https://github.com/typeorm/typeorm/issues/13231
describe("migrations > revert > foreign keys", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Author, Post],
            migrations: [AddNickname1700000000000],
            enabledDrivers: ["better-sqlite3", "sqljs"],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    afterEach(() => sinon.restore())
    after(() => closeTestingConnections(dataSources))

    const expectForeignKeysEnforced = (dataSource: DataSource) =>
        dataSource.manager
            .insert(Post, { id: 2, author: { id: 404 } })
            .should.be.rejectedWith("FOREIGN KEY constraint failed")

    for (const transaction of ["all", "each", "none"] as const) {
        it(`should keep rows referencing a rebuilt table (transaction: ${transaction})`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await dataSource.runMigrations()
                    await dataSource.manager.insert(Author, { id: 1 })
                    await dataSource.manager.insert(Post, {
                        id: 1,
                        author: { id: 1 },
                    })

                    await dataSource.undoLastMigration({ transaction })

                    expect(await dataSource.manager.count(Post)).to.equal(1)
                    await expectForeignKeysEnforced(dataSource)
                }),
            ))

        it(`should enforce foreign keys after a failed revert (transaction: ${transaction})`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    // the column is never added, so dropping it fails
                    await dataSource.runMigrations({ fake: true })

                    await dataSource
                        .undoLastMigration({ transaction })
                        .should.be.rejectedWith(
                            `Column "nickname" was not found`,
                        )

                    await expectForeignKeysEnforced(dataSource)
                }),
            ))
    }

    it("should restore the schema and migration history if the revert fails", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.runMigrations()
                await using queryRunner = dataSource.createQueryRunner()
                sinon
                    .stub(queryRunner, "commitTransaction")
                    .rejects(new Error("commit failed"))

                await dataSource
                    .undoLastMigration()
                    .should.be.rejectedWith("commit failed")

                expect(
                    await queryRunner.hasColumn("author", "nickname"),
                ).to.equal(true)
                const hasPendingMigrations = await dataSource.showMigrations()
                expect(hasPendingMigrations).to.equal(false)
                await expectForeignKeysEnforced(dataSource)
            }),
        ))

    for (const event of [
        "beforeTransactionStart",
        "afterTransactionStart",
    ] as const) {
        it(`should enforce foreign keys after a subscriber fails in ${event}`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await dataSource.runMigrations()
                    sinon.replace(dataSource, "subscribers", [
                        { [event]: () => Promise.reject(new Error(event)) },
                    ])

                    await dataSource
                        .undoLastMigration()
                        .should.be.rejectedWith(event)

                    await expectForeignKeysEnforced(dataSource)
                }),
            ))
    }

    it("should not roll back a transaction opened by the caller", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.runMigrations()
                await dataSource.query("BEGIN")
                await dataSource.manager.insert(Author, { id: 1 })

                await dataSource
                    .undoLastMigration()
                    .should.be.rejectedWith(
                        "cannot start a transaction within a transaction",
                    )

                await dataSource.query("COMMIT")
                expect(await dataSource.manager.count(Author)).to.equal(1)
            }),
        ))

    it("should throw the original error if foreign keys cannot be switched back on", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                // the column is never added, so dropping it fails
                await dataSource.runMigrations({ fake: true })
                await using queryRunner = dataSource.createQueryRunner()
                sinon.stub(queryRunner, "afterMigration").rejects()
                const release = sinon.spy(queryRunner, "release")

                await dataSource
                    .undoLastMigration()
                    .should.be.rejectedWith(`Column "nickname" was not found`)

                sinon.assert.calledOnce(release)
            }),
        ))
})
