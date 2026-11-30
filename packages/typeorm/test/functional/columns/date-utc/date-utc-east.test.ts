import "reflect-metadata"
import { expect } from "chai"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Event } from "./entity/Event"
import type { DataSource } from "../../../../src"

// https://github.com/typeorm/typeorm/issues/13134
describe("columns > date utc flag > east of UTC", () => {
    let originalTZ: string | undefined
    let dataSources: DataSource[]

    before(async () => {
        originalTZ = process.env.TZ
        process.env.TZ = "Asia/Tokyo"
        dataSources = await createTestingConnections({
            entities: [Event],
            enabledDrivers: ["postgres", "cockroachdb"],
        })
    })

    after(async () => {
        process.env.TZ = originalTZ
        await closeTestingConnections(dataSources)
    })

    beforeEach(() => reloadTestingDatabases(dataSources))

    it("should read back the stored day of a utc date column", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Event)
                const event = new Event()
                event.localDate = new Date(2026, 10, 30)
                event.utcDate = new Date(Date.UTC(2026, 10, 30))
                await repository.save(event)

                const loaded = await repository.findOneByOrFail({
                    id: event.id,
                })
                expect(loaded.utcDate).to.equal("2026-11-30")
                expect(loaded.localDate).to.equal("2026-11-30")

                // copying the loaded values must keep the same day
                const copy = repository.create({
                    localDate: loaded.localDate,
                    utcDate: loaded.utcDate,
                })
                await repository.save(copy)

                const copied = await repository.findOneByOrFail({
                    id: copy.id,
                })
                expect(copied.utcDate).to.equal("2026-11-30")
                expect(copied.localDate).to.equal("2026-11-30")
            }),
        ))
})
