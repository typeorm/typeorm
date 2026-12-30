import { expect } from "chai"
import "reflect-metadata"

import type { DataSource } from "../../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../../utils/test-utils"
import { Measurement } from "./entity/Measurement"

describe("schema builder > column > change > floating point default", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Measurement],
            enabledDrivers: ["mysql", "mariadb"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should keep the fraction of the default value", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { id } = await dataSource.manager.save(new Measurement())
                const measurement = await dataSource.manager.findOneByOrFail(
                    Measurement,
                    { id },
                )

                expect(measurement.float).to.equal(10.5)
                expect(measurement.double).to.equal(0.1)
                expect(measurement.doublePrecision).to.equal(-2.75)
                expect(measurement.real).to.equal(0.5)
                expect(measurement.rounded).to.be.closeTo(Math.PI, 1e-5)
                expect(measurement.small).to.equal(1e-7)
                expect(measurement.large).to.equal(1.5e25)
                expect(measurement.withScale).to.equal(10.5)
                expect(Number(measurement.decimal)).to.equal(10)
            }),
        ))

    it("should not generate queries when the default value did not change", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const sqlInMemory = await dataSource.driver
                    .createSchemaBuilder()
                    .log()

                expect(sqlInMemory.upQueries).to.be.empty
                expect(sqlInMemory.downQueries).to.be.empty
            }),
        ))

    it("should recognize a changed default value", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const column = dataSource
                    .getMetadata(Measurement)
                    .findColumnWithPropertyName("float")!
                column.default = 10.6

                try {
                    await dataSource.synchronize()

                    await using queryRunner = dataSource.createQueryRunner()
                    const table = await queryRunner.getTable("measurement")
                    expect(
                        Number(
                            table!
                                .findColumnByName("float")!
                                .default.replaceAll("'", ""),
                        ),
                    ).to.equal(10.6)
                } finally {
                    column.default = 10.5
                }
            }),
        ))
})
