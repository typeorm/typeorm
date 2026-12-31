import { expect } from "chai"
import type { ColumnMetadata } from "../../../src/metadata/ColumnMetadata"

// Importing from the package entry point is the point of the regression:
// `DateUtils` must be re-exported from "typeorm", like its sibling utilities.
// See https://github.com/typeorm/typeorm/issues/3948
import { DateUtils } from "../../../src"
import { DateUtils as DateUtilsDirect } from "../../../src/util/DateUtils"

describe("DateUtils", () => {
    describe("stringToSimpleEnum", () => {
        it("preserves declared string members that resemble numbers", () => {
            const column = { enum: [0, 1, "01", ""] } as ColumnMetadata
            expect(DateUtils.stringToSimpleEnum("01", column)).to.equal("01")
            expect(DateUtils.stringToSimpleEnum("", column)).to.equal("")
            expect(DateUtils.stringToSimpleEnum("1", column)).to.equal(1)
        })

        it("keeps numeric precedence when two members serialize identically", () => {
            const column = { enum: [1, "1"] } as ColumnMetadata
            expect(DateUtils.stringToSimpleEnum("1", column)).to.equal(1)
        })

        it("round trips mixed array members without losing leading zeros", () => {
            const column = { enum: [1, "01"], isArray: true } as ColumnMetadata
            const stored = DateUtils.simpleEnumToString(["01", 1])
            expect(DateUtils.stringToSimpleEnum(stored, column)).to.deep.equal([
                "01",
                1,
            ])
        })
    })

    it("should be exported from the package entry point", () => {
        expect(DateUtils).to.be.a("function")
        expect(DateUtils).to.equal(DateUtilsDirect)
    })

    it("should expose its static helpers through the public export", () => {
        const date = new Date(Date.UTC(2023, 4, 9))
        expect(DateUtils.mixedDateToDateString(date, { utc: true })).to.equal(
            "2023-05-09",
        )
    })
})
