import { expect } from "chai"

// Importing from the package entry point is the point of the regression:
// `DateUtils` must be re-exported from "typeorm", like its sibling utilities.
// See https://github.com/typeorm/typeorm/issues/3948
import { DateUtils } from "../../../src"
import { DateUtils as DateUtilsDirect } from "../../../src/util/DateUtils"

describe("DateUtils", () => {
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

describe("DateUtils.mixedDateToDate", () => {
    it("should drop the milliseconds without changing the given date", () => {
        const date = new Date(Date.UTC(2024, 0, 15, 10, 30, 45, 123))

        const result = DateUtils.mixedDateToDate(date, false, false)

        expect(result.getUTCMilliseconds()).to.equal(0)
        expect(result.getTime()).to.equal(Date.UTC(2024, 0, 15, 10, 30, 45, 0))
        expect(date.getUTCMilliseconds()).to.equal(123)
    })

    it("should keep the milliseconds when asked to", () => {
        const date = new Date(Date.UTC(2024, 0, 15, 10, 30, 45, 123))

        const result = DateUtils.mixedDateToDate(date, false, true)

        expect(result.getTime()).to.equal(date.getTime())
    })
})
