import { expect } from "chai"
import { DriverUtils } from "../../../src/driver/DriverUtils"
import { MongoDriver } from "../../../src/driver/mongodb/MongoDriver"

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

        it("should keep the mongodb+srv scheme from the url", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                type: "mongodb",
                url: "mongodb+srv://user:pass@cluster.example.net/db?retryWrites=true",
            })

            expect(result.type).to.equal("mongodb+srv")
            expect(result.host).to.equal("cluster.example.net")
        })

        it("should let an explicit host override the url replica seed list", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                type: "mongodb",
                url: "mongodb://seed1:27017,seed2:27018/db?replicaSet=rs0",
                host: "explicit-host",
                port: 27099,
            })

            expect(result.host).to.equal("explicit-host")
            expect(result.port).to.equal(27099)
            expect(result.hostReplicaSet).to.equal(undefined)
            expect(result.replicaSet).to.equal("rs0")
        })

        it("should fall back to the first url seed when the replica set is cleared", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                type: "mongodb",
                url: "mongodb://seed1:27017,seed2:27018/db?replicaSet=rs0",
                replicaSet: "",
            })

            expect(result.host).to.equal("seed1")
            expect(result.port).to.equal(27017)
            expect(result.hostReplicaSet).to.equal(undefined)
        })

        it("should parse case-insensitive and percent-encoded boolean options", () => {
            const result = DriverUtils.buildMongoDBDriverOptions({
                type: "mongodb",
                url: "mongodb://seed1:27017/db?TLS=false&retryWrites=%66alse&REPLICASET=rs0",
            })

            expect(result.tls).to.equal(false)
            expect(result.retryWrites).to.equal(false)
            expect(result.replicaSet).to.equal("rs0")
            expect(result.hostReplicaSet).to.equal("seed1:27017")
        })

        it("should forward retryReads and other boolean options to the MongoDB client", () => {
            const options = DriverUtils.buildMongoDBDriverOptions({
                type: "mongodb",
                url: "mongodb://host:27017/db?retryReads=false&ssl=false&loadBalanced=true&tlsAllowInvalidHostnames=true&tlsInsecure=true",
            })
            const driver = new MongoDriver({
                options: { type: "mongodb", driver: {} },
            } as any)
            const connectionOptions = (driver as any).buildConnectionOptions(
                options,
            )

            expect(connectionOptions.retryReads).to.equal(false)
            expect(connectionOptions.ssl).to.equal(false)
            expect(connectionOptions.loadBalanced).to.equal(true)
            expect(connectionOptions.tlsAllowInvalidHostnames).to.equal(true)
            expect(connectionOptions.tlsInsecure).to.equal(true)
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
