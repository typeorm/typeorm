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

    it("should format the UTC time of a date when utc is set", () => {
        const originalTZ = process.env.TZ
        process.env.TZ = "Asia/Kolkata"
        try {
            const time = new Date(Date.UTC(1970, 0, 1, 8, 5, 3))
            expect(DateUtils.mixedTimeToString(time)).to.equal("13:35:03")
            expect(DateUtils.mixedTimeToString(time, false, true)).to.equal(
                "08:05:03",
            )
            expect(DateUtils.mixedTimeToString(time, true, true)).to.equal(
                "08:05",
            )
        } finally {
            if (originalTZ === undefined) delete process.env.TZ
            else process.env.TZ = originalTZ
        }
    })

    it("should expose its static helpers through the public export", () => {
        const date = new Date(Date.UTC(2023, 4, 9))
        expect(DateUtils.mixedDateToDateString(date, { utc: true })).to.equal(
            "2023-05-09",
        )
    })
})
