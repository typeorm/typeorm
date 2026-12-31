import { expect } from "chai"
import { DataSource, EntitySchema, QueryFailedError } from "../../../../src"
import { setupSingleTestingConnection } from "../../../utils/test-utils"

describe("node-sqlite driver", () => {
    const item = new EntitySchema<{
        id: number
        active: boolean
        payload: Buffer
    }>({
        name: "Item",
        columns: {
            id: { type: Number, primary: true, generated: true },
            active: { type: Boolean },
            payload: { type: "blob" },
        },
    })

    let dataSource: DataSource

    before(function () {
        if (!setupSingleTestingConnection("node-sqlite", {})) this.skip()
    })

    beforeEach(async () => {
        dataSource = new DataSource({
            type: "node-sqlite",
            database: ":memory:",
            entities: [item],
            synchronize: true,
            timeout: 1234,
            statementCacheSize: 2,
            prepareDatabase(db) {
                db.function("double_value", (value: number) => value * 2)
            },
        })
        await dataSource.initialize()
    })

    afterEach(async () => {
        if (dataSource.isInitialized) await dataSource.destroy()
    })

    it("should configure the native connection before use", async () => {
        expect(await dataSource.query("PRAGMA busy_timeout")).to.deep.equal([
            { timeout: 1234 },
        ])
        expect(await dataSource.query("PRAGMA foreign_keys")).to.deep.equal([
            { foreign_keys: 1 },
        ])
        expect(
            await dataSource.query("SELECT double_value(?) AS n", [21]),
        ).to.deep.equal([{ n: 42 }])
    })

    it("should round-trip generated ids, booleans and blobs", async () => {
        const repository = dataSource.getRepository(item)
        const payload = Buffer.from([0, 128, 255])
        const saved = await repository.save({ active: true, payload })
        expect(saved.id).to.equal(1)
        const loaded = await repository.findOneByOrFail({ id: saved.id })
        expect(loaded.active).to.equal(true)
        expect(Buffer.isBuffer(loaded.payload)).to.equal(true)
        expect(loaded.payload).to.deep.equal(payload)
        expect(
            (await repository.update(saved.id, { active: false })).affected,
        ).to.equal(1)
        expect((await repository.delete(saved.id)).affected).to.equal(1)
    })

    it("should return plain rows for returning and cached queries", async () => {
        const [row] = await dataSource.query(
            "INSERT INTO item (active, payload) VALUES (?, ?) RETURNING id, active",
            [true, Buffer.from("test")],
        )
        expect(Object.getPrototypeOf(row)).to.equal(Object.prototype)
        expect(row).to.deep.equal({ id: 1, active: 1 })
        const sql = "SELECT id FROM item WHERE active = ?"
        expect(await dataSource.query(sql, [false])).to.deep.equal([])
        expect(await dataSource.query(sql, [true])).to.deep.equal([{ id: 1 }])
    })

    it("should roll back on a native constraint error", async () => {
        await expect(
            dataSource.transaction(async (manager) => {
                await manager.insert(item, {
                    active: true,
                    payload: Buffer.from("test"),
                })
                await manager.query("INSERT INTO item DEFAULT VALUES")
            }),
        ).to.be.rejectedWith(QueryFailedError)
        expect(await dataSource.getRepository(item).count()).to.equal(0)
    })
})
