import { expect } from "chai"
import { DriverUtils } from "../../../src/driver/DriverUtils"

describe("driver > DriverUtils", () => {
    describe("buildMongoDBDriverOptions", () => {
        it("should let explicit options override url parameters", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                type: "mongodb",
                url: "mongodb://urluser:urlpass@urlhost:27017/urldb?tls=false",
                host: "explicit-host",
                database: "explicit-db",
                username: "explicit-user",
                tls: true,
            })

            expect(result.host).to.equal("explicit-host")
            expect(result.database).to.equal("explicit-db")
            expect(result.username).to.equal("explicit-user")
            expect(result.tls).to.equal(true)
        })

        it("should let a falsy explicit option override the url", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                url: "mongodb://user:pass@host:27017/db?tls=true",
                tls: false,
            })

            expect(result.tls).to.equal(false)
        })

        it("should not let undefined explicit options overwrite url values", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                url: "mongodb://user:pass@host:27017/db",
                host: undefined,
                database: undefined,
                username: undefined,
            })

            expect(result.host).to.equal("host")
            expect(result.database).to.equal("db")
            expect(result.username).to.equal("user")
        })

        it("should fill in options that are only set in the url", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                type: "mongodb",
                url: "mongodb://user:pass@host:27018/db?replicaSet=abc",
                database: "explicit-db",
            })

            expect(result.hostReplicaSet).to.equal("host:27018")
            expect(result.database).to.equal("explicit-db")
            expect(result.replicaSet).to.equal("abc")
        })

        it("should parse boolean options from the url as booleans", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                url: "mongodb://user:pass@host:27017/db?tls=false&retryWrites=true&directConnection=false",
            })

            expect(result.tls).to.equal(false)
            expect(result.retryWrites).to.equal(true)
            expect(result.directConnection).to.equal(false)
        })

        it("should keep non-boolean options from the url as strings", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                url: "mongodb://user:pass@host:27017/db?replicaSet=abc&w=majority&authSource=admin",
            })

            expect(result.replicaSet).to.equal("abc")
            expect(result.w).to.equal("majority")
            expect(result.authSource).to.equal("admin")
        })
    })

    describe("buildDriverOptions", () => {
        it("should let explicit options override url parameters", () => {
            const result = DriverUtils.buildDriverOptions({
                type: "postgres",
                url: "postgres://urluser:urlpass@urlhost:5432/urldb",
                host: "explicit-host",
                database: "explicit-db",
            })

            expect(result.host).to.equal("explicit-host")
            expect(result.database).to.equal("explicit-db")
            expect(result.username).to.equal("urluser")
            expect(result.port).to.equal(5432)
        })

        it("should not let undefined explicit options overwrite url values", () => {
            const result = DriverUtils.buildDriverOptions({
                url: "postgres://user:pass@host:5432/db",
                host: undefined,
                database: undefined,
            })

            expect(result.host).to.equal("host")
            expect(result.database).to.equal("db")
        })
    })
})
