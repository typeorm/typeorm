import { expect } from "chai"
import { DriverUtils } from "../../../src/driver/DriverUtils"

describe("DriverUtils", () => {
    describe("parse mongo url", () => {
        it("should return a mongo url with a replica set", () => {
            const url =
                "mongodb://username:password@someHost1:27017,someHost2:27018/myDatabase?replicaSet=abc&tls=true"
            const result = DriverUtils.buildMongoDBDriverOptions({ url })

            expect(result).to.eql({
                database: "myDatabase",
                hostReplicaSet: "someHost1:27017,someHost2:27018",
                password: "password",
                replicaSet: "abc",
                tls: "true",
                type: "mongodb",
                url,
                username: "username",
            })
        })

        it("should return a mongo url without a replica set", () => {
            const url =
                "mongodb://username:password@someHost1:27017/myDatabase?tls=true"
            const result = DriverUtils.buildMongoDBDriverOptions({ url })

            expect(result).to.eql({
                database: "myDatabase",
                host: "someHost1",
                port: 27017,
                password: "password",
                tls: "true",
                type: "mongodb",
                url,
                username: "username",
            })
        })
    })

    // https://github.com/typeorm/typeorm/issues/4878
    describe("url without credentials", () => {
        for (const method of [
            "buildDriverOptions",
            "buildMongoDBDriverOptions",
        ] as const) {
            describe(method, () => {
                it("should keep the username and password options", () => {
                    const result = DriverUtils[method]({
                        url: "protocol://host:1234/database",
                        host: "other-host",
                        port: 5432,
                        database: "other-database",
                        username: "username",
                        password: "password",
                    })

                    expect(result).to.include({
                        host: "host",
                        port: 1234,
                        database: "database",
                        username: "username",
                        password: "password",
                    })
                })

                it("should keep the password option when the url only has a username", () => {
                    const result = DriverUtils[method]({
                        url: "protocol://url-username@host/database",
                        username: "username",
                        password: "password",
                    })

                    expect(result).to.include({
                        username: "url-username",
                        password: "password",
                    })
                })

                it("should prefer the credentials of the url", () => {
                    const result = DriverUtils[method]({
                        url: "protocol://url-username:url-p%40ss@host/database",
                        username: "username",
                        password: "password",
                    })

                    expect(result).to.include({
                        username: "url-username",
                        password: "url-p@ss",
                    })
                })

                it("should prefer an explicitly empty username in the url", () => {
                    const result = DriverUtils[method]({
                        url: "protocol://:url-password@host/database",
                        username: "username",
                        password: "password",
                    })

                    expect(result).to.include({
                        username: "",
                        password: "url-password",
                    })
                })

                it("should prefer an explicitly empty password in the url", () => {
                    const result = DriverUtils[method]({
                        url: "protocol://url-username:@host/database",
                        password: "password",
                    })

                    expect(result).to.include({
                        username: "url-username",
                        password: "",
                    })
                })
            })
        }
    })
})
