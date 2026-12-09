import "reflect-metadata"
import { expect } from "chai"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import type { DataSource } from "../../../../../src/data-source/DataSource"
import { EventSchema } from "./entity/Event"

describe("entity-schema > columns > postgres", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [EventSchema],
            enabledDrivers: ["postgres"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should pass generatedIdentity and utc to the column metadata", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const metadata = dataSource.getMetadata(EventSchema)
                expect(
                    metadata.findColumnWithPropertyName("id")!
                        .generatedIdentity,
                ).to.equal("ALWAYS")
                expect(
                    metadata.findColumnWithPropertyName("day")!.utc,
                ).to.equal(true)

                const queryRunner = dataSource.createQueryRunner()
                try {
                    const table = await queryRunner.getTable("event")
                    expect(
                        table!.findColumnByName("id")!.generatedIdentity,
                    ).to.equal("ALWAYS")
                } finally {
                    await queryRunner.release()
                }
            }),
        ))
})
