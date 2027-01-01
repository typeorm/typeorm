import { expect } from "chai"

import { VersionUtils } from "../../../src/util/VersionUtils"

describe("VersionUtils", () => {
    describe("isGreaterOrEqual", () => {
        it("should return false when comparing invalid versions", () => {
            expect(VersionUtils.isGreaterOrEqual("", "")).to.equal(false)
            expect(VersionUtils.isGreaterOrEqual(undefined, "0.0.1")).to.equal(
                false,
            )
            // Non-numeric segments used to parse as NaN and every
            // comparison against NaN is false, so unparseable versions
            // could return true and enable version-gated features.
            expect(VersionUtils.isGreaterOrEqual("abc", "1.0")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("12.x", "12.0")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("1..3", "1.0")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("-1.0", "0")).to.equal(
                false,
            )
            expect(
                VersionUtils.isGreaterOrEqual(
                    "CockroachDB CCL v23.1.0",
                    "20.2.19",
                ),
            ).to.equal(false)
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "x")).to.equal(
                false,
            )
        })

        it("should still parse versions with suffixes", () => {
            expect(
                VersionUtils.isGreaterOrEqual(
                    "10.2.27-MariaDB-10.2.27+maria~jessie-log",
                    "10.2.0",
                ),
            ).to.equal(true)
            expect(
                VersionUtils.isGreaterOrEqual("8.4.4-standard", "8.0.0"),
            ).to.equal(true)
            expect(
                VersionUtils.isGreaterOrEqual("11.2-YB-2.18.1.0-b0", "12.0"),
            ).to.equal(false)
        })

        it("should return false when targetVersion is larger", () => {
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "1.2.4")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "1.4.3")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "2.2.3")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2", "1.3")).to.equal(false)
            expect(VersionUtils.isGreaterOrEqual("1.2", "1.3.1")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "1.3")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("1", "2")).to.equal(false)
            expect(VersionUtils.isGreaterOrEqual("1.2", "1.2.1")).to.equal(
                false,
            )
            expect(VersionUtils.isGreaterOrEqual("10.0", "10.0.5")).to.equal(
                false,
            )
            expect(
                VersionUtils.isGreaterOrEqual(
                    "2.00.040.00.20190729.1",
                    "2.00.076.00.1705400033",
                ),
            ).to.equal(false)
            expect(
                VersionUtils.isGreaterOrEqual(
                    "4.00.000.00.1732616693",
                    "4.00.000.00.1739875052",
                ),
            ).to.equal(false)
        })

        it("should return true when targetVersion is smaller", () => {
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "1.2.2")).to.equal(
                true,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "1.1.3")).to.equal(
                true,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "1.1.5")).to.equal(
                true,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "0.2.3")).to.equal(
                true,
            )
            expect(VersionUtils.isGreaterOrEqual("1.2", "1.2")).to.equal(true)
            expect(VersionUtils.isGreaterOrEqual("1.3", "1.2.3")).to.equal(true)
            expect(VersionUtils.isGreaterOrEqual("1.2.3", "1.2")).to.equal(true)
            expect(VersionUtils.isGreaterOrEqual("1", "1")).to.equal(true)
            expect(
                VersionUtils.isGreaterOrEqual(
                    "2.00.076.00.1705400033",
                    "2.00.040.00.20190729.1",
                ),
            ).to.equal(true)
            expect(
                VersionUtils.isGreaterOrEqual(
                    "4.00.000.00.1739875052",
                    "4.00.000.00.1732616693",
                ),
            ).to.equal(true)
        })
    })
})
