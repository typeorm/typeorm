import { expect } from "chai"
import { AuroraMysqlDriver } from "../../../src/driver/aurora-mysql/AuroraMysqlDriver"
import { MysqlDriver } from "../../../src/driver/mysql/MysqlDriver"

describe("driver > MySQL default values", () => {
    const drivers = [
        ["MysqlDriver", Object.create(MysqlDriver.prototype) as MysqlDriver],
        [
            "AuroraMysqlDriver",
            Object.create(AuroraMysqlDriver.prototype) as AuroraMysqlDriver,
        ],
    ] as const

    for (const [name, driver] of drivers) {
        describe(name, () => {
            for (const type of ["varchar", "enum"] as const) {
                it(`escapes backslashes before apostrophes for ${type} defaults`, () => {
                    const defaultValue = "x\\'\\path"

                    expect(
                        driver.normalizeDefault({
                            type,
                            default: defaultValue,
                        } as Parameters<MysqlDriver["normalizeDefault"]>[0]),
                    ).to.equal("'x\\\\''\\\\path'")
                })
            }
        })
    }
})
