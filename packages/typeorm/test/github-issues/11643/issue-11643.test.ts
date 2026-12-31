import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../utils/test-utils"
import { Setting } from "./entity/Setting"

describe("github issues > #11643 sqlite boolean read and write behaviors are not consistent", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
            schemaCreate: true,
            dropSchema: true,
            enabledDrivers: ["better-sqlite3", "sqljs"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should persist a raw truthy value read from the database as true", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repo = dataSource.getRepository(Setting)
                const { id } = await repo.save(repo.create({ enabled: true }))

                // raw selects return the value as sqlite stores it: 1
                const raw = await repo
                    .createQueryBuilder("setting")
                    .select(["setting.id", "setting.enabled"])
                    .where("setting.id = :id", { id })
                    .getRawOne()
                expect(raw.setting_enabled).to.equal(1)

                // saving the raw value back must not flip it to false
                await repo.save({
                    id: raw.setting_id,
                    enabled: raw.setting_enabled,
                })

                const reloaded = await repo.findOneByOrFail({ id })
                expect(reloaded.enabled).to.equal(true)
            }),
        ))

    it("should persist truthy and falsy values consistently with hydration", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repo = dataSource.getRepository(Setting)

                const truthy = await repo.save({ enabled: 1 as any })
                const falsy = await repo.save({ enabled: 0 as any })

                expect(
                    (await repo.findOneByOrFail({ id: truthy.id })).enabled,
                ).to.equal(true)
                expect(
                    (await repo.findOneByOrFail({ id: falsy.id })).enabled,
                ).to.equal(false)
            }),
        ))
})
