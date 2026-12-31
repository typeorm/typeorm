import { expect } from "chai"
import { SqlServerDriver } from "../../../src/driver/sqlserver/SqlServerDriver"

describe("driver > sqlserver > normalizeType", () => {
    const driver = Object.create(SqlServerDriver.prototype)

    it("should map simple-json to nvarchar(MAX) for SQL Server JSON functions", () => {
        expect(driver.normalizeType({ type: "simple-json" })).to.equal(
            "nvarchar(MAX)",
        )
    })

    it("should keep simple-array as ntext", () => {
        expect(driver.normalizeType({ type: "simple-array" })).to.equal("ntext")
    })
})
