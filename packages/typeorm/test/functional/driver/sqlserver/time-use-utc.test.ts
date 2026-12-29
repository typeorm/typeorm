import "reflect-metadata"
import { expect } from "chai"
import sinon from "sinon"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
    setupTestingConnections,
} from "../../../utils/test-utils"
import { DataSource } from "../../../../src"
import { Shift } from "./entity/Shift"

// https://github.com/typeorm/typeorm/issues/10403
for (const useUTC of [true, false]) {
    describe(`driver > sqlserver > time columns with useUTC ${useUTC}`, () => {
        let originalTZ: string | undefined
        let dataSources: DataSource[]

        const getStoredTime = async (dataSource: DataSource) => {
            const [row] = await dataSource.query(
                `SELECT CONVERT(varchar(8), "startsAt", 108) AS "startsAt" FROM "shift"`,
            )
            return row.startsAt
        }

        before(async () => {
            originalTZ = process.env.TZ
            process.env.TZ = "Asia/Kolkata"
            dataSources = await createTestingConnections({
                entities: [Shift],
                enabledDrivers: ["mssql"],
                driverSpecific: {
                    options: { useUTC },
                },
            })
        })

        after(async () => {
            if (originalTZ === undefined) delete process.env.TZ
            else process.env.TZ = originalTZ
            await closeTestingConnections(dataSources)
        })

        beforeEach(() => reloadTestingDatabases(dataSources))

        it("should read a stored time without shifting it by the local time zone", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await dataSource.query(
                        `INSERT INTO "shift" ("startsAt") VALUES ('08:15:30')`,
                    )

                    const shift = await dataSource.manager.findOneByOrFail(
                        Shift,
                        {},
                    )

                    expect(shift.startsAt).to.equal("08:15:30")
                }),
            ))

        it("should store a time string without shifting it by the local time zone", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const shift = new Shift()
                    shift.startsAt = "08:15:30"
                    await dataSource.manager.save(shift)

                    expect(await getStoredTime(dataSource)).to.equal("08:15:30")

                    const loadedShift =
                        await dataSource.manager.findOneByOrFail(Shift, {
                            id: shift.id,
                        })
                    expect(loadedShift.startsAt).to.equal("08:15:30")
                }),
            ))

        it("should store and find a time string with a fraction of a second", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    for (const [startsAt, stored] of [
                        ["08:15:30.250", "08:15:30.2500000"],
                        ["08:15:30.5", "08:15:30.5000000"],
                        ["23:59:59.9999999", "23:59:59.9990000"],
                    ]) {
                        const shift = new Shift()
                        shift.startsAt = startsAt
                        await dataSource.manager.save(shift)

                        const [row] = await dataSource.query(
                            `SELECT CAST("startsAt" AS varchar(16)) AS "startsAt" FROM "shift" WHERE "id" = ${shift.id}`,
                        )
                        expect(row.startsAt).to.equal(stored)

                        const foundShift = await dataSource.manager.findOneBy(
                            Shift,
                            { startsAt },
                        )
                        expect(foundShift?.id).to.equal(shift.id)
                    }
                }),
            ))

        it("should store and find a time that the clocks skip today", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    process.env.TZ = "America/New_York"
                    const clock = sinon.useFakeTimers({
                        now: new Date("2026-03-08T12:00:00-04:00"),
                        toFake: ["Date"],
                    })
                    try {
                        const shift = new Shift()
                        shift.startsAt = "02:10:15"
                        await dataSource.manager.save(shift)

                        expect(await getStoredTime(dataSource)).to.equal(
                            "02:10:15",
                        )

                        const foundShift = await dataSource.manager.findOneBy(
                            Shift,
                            { startsAt: "02:10:15" },
                        )
                        expect(foundShift?.id).to.equal(shift.id)
                    } finally {
                        clock.restore()
                        process.env.TZ = "Asia/Kolkata"
                    }
                }),
            ))

        it("should store and find a time string without seconds", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const clock = sinon.useFakeTimers({
                        now: new Date("2026-06-01T12:14:35Z"),
                        toFake: ["Date"],
                    })
                    try {
                        const shift = new Shift()
                        shift.startsAt = "08:15"
                        await dataSource.manager.save(shift)

                        expect(await getStoredTime(dataSource)).to.equal(
                            "08:15:00",
                        )

                        clock.setSystemTime(new Date("2026-06-01T12:14:46Z"))
                        const foundShift = await dataSource.manager.findOneBy(
                            Shift,
                            { startsAt: "08:15" },
                        )
                        expect(foundShift?.id).to.equal(shift.id)
                    } finally {
                        clock.restore()
                    }
                }),
            ))

        it("should store the local time of a Date", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const shift = new Shift()
                    shift.startsAt = new Date(2026, 5, 1, 8, 15, 30)
                    await dataSource.manager.save(shift)

                    expect(await getStoredTime(dataSource)).to.equal("08:15:30")

                    const loadedShift =
                        await dataSource.manager.findOneByOrFail(Shift, {
                            id: shift.id,
                        })
                    expect(loadedShift.startsAt).to.equal("08:15:30")
                }),
            ))

        it("should store and find the nanosecondDelta of a Date", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    // not enumerable, the mssql client reads it anyway
                    const createDate = () =>
                        Object.defineProperty(
                            new Date(2026, 5, 1, 8, 15, 30, 250),
                            "nanosecondDelta",
                            { value: 0.0001234 },
                        )
                    const shift = new Shift()
                    shift.startsAt = createDate()
                    await dataSource.manager.save(shift)

                    const [row] = await dataSource.query(
                        `SELECT CAST("startsAt" AS varchar(16)) AS "startsAt" FROM "shift"`,
                    )
                    expect(row.startsAt).to.equal("08:15:30.2501234")

                    const foundShift = await dataSource.manager.findOneBy(
                        Shift,
                        { startsAt: createDate() },
                    )
                    expect(foundShift?.id).to.equal(shift.id)
                }),
            ))

        it("should find a time saved as a Date by an equal Date", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const shift = new Shift()
                    shift.startsAt = new Date(2026, 5, 1, 8, 15, 30)
                    await dataSource.manager.save(shift)

                    const foundShift = await dataSource.manager.findOneBy(
                        Shift,
                        { startsAt: new Date(2026, 5, 1, 8, 15, 30) },
                    )
                    expect(foundShift?.id).to.equal(shift.id)
                }),
            ))

        it("should find a time saved as a Date by a time string", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const shift = new Shift()
                    shift.startsAt = new Date(2026, 5, 1, 8, 15, 30)
                    await dataSource.manager.save(shift)

                    const foundShift = await dataSource.manager.findOneBy(
                        Shift,
                        { startsAt: "08:15:30" },
                    )
                    expect(foundShift?.id).to.equal(shift.id)
                }),
            ))

        it("should leave a date and time string in a find condition to the mssql client", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await dataSource.query(
                        `INSERT INTO "shift" ("startsAt") VALUES ('08:15:30'), ('10:15:30')`,
                    )

                    // 08:15:30 in the time zone the client uses
                    const startsAt = useUTC
                        ? "2026-06-01T08:15:30.000Z"
                        : "2026-06-01T02:45:30.000Z"
                    const shifts = await dataSource.manager.findBy(Shift, {
                        startsAt,
                    })
                    expect(shifts.map((shift) => shift.startsAt)).to.deep.equal(
                        ["08:15:30"],
                    )
                }),
            ))

        it("should refuse an invalid time string in a find condition", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    for (const startsAt of ["", "25:00", "08:15:30 PM"]) {
                        await expect(
                            dataSource.manager.findBy(Shift, { startsAt }),
                        ).to.be.rejectedWith("Invalid time")
                    }
                }),
            ))
    })
}

describe("driver > sqlserver > time columns with useUTC in options and extra.options", () => {
    let originalTZ: string | undefined

    before(() => {
        originalTZ = process.env.TZ
        process.env.TZ = "Asia/Kolkata"
    })

    after(() => {
        if (originalTZ === undefined) delete process.env.TZ
        else process.env.TZ = originalTZ
    })

    for (const [name, extra, useUTC] of [
        ["no extra.options", {}, true],
        ["extra.options undefined", { options: undefined }, false],
        ["extra.options null", { options: null }, false],
        ["extra.options empty", { options: {} }, false],
        ["useUTC off in extra.options", { options: { useUTC: false } }, false],
        ["useUTC on in extra.options", { options: { useUTC: true } }, true],
    ] as const) {
        it(`should store and read a time as given with useUTC on in options and ${name}`, () =>
            Promise.all(
                setupTestingConnections({
                    entities: [Shift],
                    enabledDrivers: ["mssql"],
                    schemaCreate: true,
                    dropSchema: true,
                }).map(async (options) => {
                    const dataSource = new DataSource({
                        ...options,
                        options: { useUTC: true },
                        extra: { ...options.extra, ...extra },
                    } as typeof options)
                    await dataSource.initialize()
                    try {
                        const shift = new Shift()
                        shift.startsAt = "08:15:30"
                        await dataSource.manager.save(shift)

                        const [row] = await dataSource.query(
                            `SELECT "startsAt", CONVERT(varchar(8), "startsAt", 108) AS "stored" FROM "shift"`,
                        )
                        expect(row.stored).to.equal("08:15:30")
                        // the client returns the time in the UTC fields when useUTC is on
                        expect(row.startsAt.getUTCHours() === 8).to.equal(
                            useUTC,
                        )

                        const loadedShift =
                            await dataSource.manager.findOneByOrFail(Shift, {
                                id: shift.id,
                            })
                        expect(loadedShift.startsAt).to.equal("08:15:30")
                    } finally {
                        await dataSource.destroy()
                    }
                }),
            ))
    }
})
