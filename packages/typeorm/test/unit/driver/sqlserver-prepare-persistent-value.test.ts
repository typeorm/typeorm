import { expect } from "chai"
import { DataSource } from "../../../src/data-source/DataSource"
import type { SqlServerDriver } from "../../../src/driver/sqlserver/SqlServerDriver"
import type { ColumnMetadata } from "../../../src/metadata/ColumnMetadata"

describe("SQL Server preparePersistentValue", () => {
    const driver = new DataSource({ type: "mssql", host: "localhost" })
        .driver as SqlServerDriver
    const column = (type: ColumnMetadata["type"]) =>
        ({ type }) as ColumnMetadata

    for (const type of ["datetime", "smalldatetime", Date] as const) {
        it(`should not change the entity's date for a ${String(type === Date ? "Date" : type)} column`, () => {
            const date = new Date(Date.UTC(2024, 0, 15, 10, 30, 45, 123))

            const value = driver.preparePersistentValue(date, column(type))

            expect(value.getUTCMilliseconds()).to.equal(0)
            expect(date.getUTCMilliseconds()).to.equal(123)
        })
    }

    it("should keep the milliseconds of a date also saved to a datetime column", () => {
        const date = new Date(Date.UTC(2024, 0, 15, 10, 30, 45, 123))

        driver.preparePersistentValue(date, column("datetime"))
        const value = driver.preparePersistentValue(date, column("datetime2"))

        expect(value.getUTCMilliseconds()).to.equal(123)
    })
})
