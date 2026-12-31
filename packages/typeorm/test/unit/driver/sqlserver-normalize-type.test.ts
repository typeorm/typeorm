import { expect } from "chai"
import { SqlServerDriver } from "../../../src/driver/sqlserver/SqlServerDriver"

describe("driver > sqlserver > normalizeType", () => {
    const driver = Object.create(SqlServerDriver.prototype)

    it("should map simple-json to nvarchar with MAX length", () => {
        expect(driver.normalizeType({ type: "simple-json" })).to.equal(
            "nvarchar",
        )
        expect(driver.getColumnLength({ type: "simple-json" })).to.equal("MAX")
    })

    it("should generate nvarchar(MAX) for simple-json", () => {
        expect(
            driver.createFullType({
                type: "nvarchar",
                length: "MAX",
                asExpression: undefined,
                precision: null,
                scale: null,
                isArray: false,
            }),
        ).to.equal("nvarchar(MAX)")
    })

    it("should compare a synced simple-json column as unchanged", () => {
        const tableColumn = { type: "nvarchar", length: "MAX" }
        const columnMetadata = {
            type: "simple-json",
            length: undefined,
            asExpression: undefined,
        }
        expect(driver.compareColumnType(tableColumn, columnMetadata)).to.equal(
            false,
        )
        expect(
            driver.compareColumnLength(tableColumn, columnMetadata),
        ).to.equal(false)
    })

    it("should keep simple-array as ntext", () => {
        expect(driver.normalizeType({ type: "simple-array" })).to.equal("ntext")
    })
})
