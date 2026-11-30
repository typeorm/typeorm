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

    // Regression: https://github.com/typeorm/typeorm/issues/13128
    describe("mixedDateToDate", () => {
        const utcCases = [
            {
                label: "year 0 leap day (0000-02-29)",
                iso: "0000-02-29T12:34:56.789Z",
            },
            {
                label: "year 0 start",
                iso: "0000-01-01T00:00:00.000Z",
            },
            {
                label: "year 0 end",
                iso: "0000-12-31T23:59:59.999Z",
            },
            {
                label: "year 1",
                iso: "0001-01-02T12:34:56.789Z",
            },
            {
                label: "year 4 leap day",
                iso: "0004-02-29T06:07:08.009Z",
            },
            {
                label: "year 99 upper boundary",
                iso: "0099-12-31T23:59:59.999Z",
            },
            {
                label: "year 100",
                iso: "0100-01-01T00:00:00.000Z",
            },
            {
                label: "negative year (-1)",
                iso: "-000001-05-15T06:07:08.009Z",
            },
            {
                label: "modern leap year (2024)",
                iso: "2024-02-29T12:34:56.789Z",
            },
        ]

        for (const { label, iso } of utcCases) {
            it(`should preserve UTC calendar fields in local time for ${label}`, () => {
                const input = new Date(iso)
                const originalTime = input.getTime()

                const result = DateUtils.mixedDateToDate(input, true)

                expect(result).to.not.equal(input)
                expect(input.getTime()).to.equal(originalTime)
                expect(result.getFullYear()).to.equal(input.getUTCFullYear())
                expect(result.getMonth()).to.equal(input.getUTCMonth())
                expect(result.getDate()).to.equal(input.getUTCDate())
                expect(result.getHours()).to.equal(input.getUTCHours())
                expect(result.getMinutes()).to.equal(input.getUTCMinutes())
                expect(result.getSeconds()).to.equal(input.getUTCSeconds())
                expect(result.getMilliseconds()).to.equal(
                    input.getUTCMilliseconds(),
                )
            })
        }

        it("should preserve years 0-99 for ISO UTC strings", () => {
            for (const iso of [
                "0000-02-29T12:34:56.789Z",
                "0001-01-02T12:34:56.789Z",
                "0099-12-31T23:59:59.999Z",
            ]) {
                const expected = new Date(iso)
                const result = DateUtils.mixedDateToDate(iso, true)

                expect(result.getFullYear()).to.equal(expected.getUTCFullYear())
                expect(result.getMonth()).to.equal(expected.getUTCMonth())
                expect(result.getDate()).to.equal(expected.getUTCDate())
                expect(result.getHours()).to.equal(expected.getUTCHours())
                expect(result.getMinutes()).to.equal(expected.getUTCMinutes())
                expect(result.getSeconds()).to.equal(expected.getUTCSeconds())
                expect(result.getMilliseconds()).to.equal(
                    expected.getUTCMilliseconds(),
                )
            }
        })

        it("should zero milliseconds when useMilliseconds is false for years 0-99", () => {
            const input = new Date("0001-01-02T12:34:56.789Z")
            const result = DateUtils.mixedDateToDate(input, true, false)

            expect(result.getFullYear()).to.equal(1)
            expect(result.getMonth()).to.equal(0)
            expect(result.getDate()).to.equal(2)
            expect(result.getHours()).to.equal(12)
            expect(result.getMinutes()).to.equal(34)
            expect(result.getSeconds()).to.equal(56)
            expect(result.getMilliseconds()).to.equal(0)
        })

        it("should preserve invalid Date when toUtc is true", () => {
            const result = DateUtils.mixedDateToDate(new Date(Number.NaN), true)
            expect(Number.isNaN(result.getTime())).to.equal(true)
        })

        it("should match Date constructor behavior across DST boundaries", () => {
            for (const iso of [
                "2024-03-10T02:30:00.000Z",
                "2024-11-03T01:30:00.000Z",
            ]) {
                const input = new Date(iso)
                const expected = new Date(
                    input.getUTCFullYear(),
                    input.getUTCMonth(),
                    input.getUTCDate(),
                    input.getUTCHours(),
                    input.getUTCMinutes(),
                    input.getUTCSeconds(),
                    input.getUTCMilliseconds(),
                )

                const result = DateUtils.mixedDateToDate(input, true)
                expect(result.getTime()).to.equal(expected.getTime())
            }
        })
    })
})
