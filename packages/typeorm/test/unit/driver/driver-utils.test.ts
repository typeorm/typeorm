import { expect } from "chai"
import { DriverUtils } from "../../../src/driver/DriverUtils"
import { MongoDriver } from "../../../src/driver/mongodb/MongoDriver"

describe("driver > DriverUtils > connection url parsing", () => {
    it("should parse a bracketed IPv6 host with a port", () => {
        const options = DriverUtils.buildDriverOptions({
            url: "postgres://user:pass@[::1]:5432/mydb",
        })

        expect(options.host).to.equal("::1")
        expect(options.port).to.equal(5432)
        expect(options.database).to.equal("mydb")
    })

    it("should parse a bracketed IPv6 host without a port", () => {
        const options = DriverUtils.buildDriverOptions({
            url: "mysql://user:pass@[2001:db8::1]/mydb",
        })

        expect(options.host).to.equal("2001:db8::1")
        expect(options.port).to.equal(undefined)
    })

    it("should parse a bracketed IPv6 host in a MongoDB url", () => {
        const options = DriverUtils.buildMongoDBDriverOptions({
            url: "mongodb://user:pass@[::1]:27017/mydb",
        })

        expect(options.host).to.equal("::1")
        expect(options.port).to.equal(27017)
    })

    it("should keep IPv6 brackets when rebuilding a MongoDB url", () => {
        const options = DriverUtils.buildMongoDBDriverOptions({
            url: "mongodb://user:pass@[::1]:27017/mydb",
        })
        const driver = Object.create(MongoDriver.prototype)

        expect(driver.buildConnectionUrl(options)).to.equal(
            "mongodb://user:pass@[::1]:27017/mydb",
        )
    })

    it("should still parse a regular host and port", () => {
        const options = DriverUtils.buildDriverOptions({
            url: "postgres://user:pass@localhost:5432/mydb",
        })

        expect(options.host).to.equal("localhost")
        expect(options.port).to.equal(5432)
    })
})
