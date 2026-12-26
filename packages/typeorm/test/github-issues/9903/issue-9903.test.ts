import "../../utils/test-setup"
import {
    createTestingConnections,
    closeTestingConnections,
    reloadTestingDatabases,
} from "../../utils/test-utils"
import type { DataSource } from "../../../src"
import { expect } from "chai"
import { User } from "./entity/User"

describe("github issues > #9903 json data type", () => {
    let dataSources: DataSource[]

    after(() => closeTestingConnections(dataSources))

    describe("json supported type for mariadb", () => {
        const expectedJsonString = JSON.stringify({
            firstName: "Quality",
            lastName: "Tester",
        })
        const newUser: User = {
            jsonData: expectedJsonString,
        }

        const badJsonUser: User = {
            jsonData: `'''faux---'''`,
        }

        before(async () => {
            dataSources = await createTestingConnections({
                entities: [__dirname + "/entity/*{.js,.ts}"],
                schemaCreate: true,
                dropSchema: true,
                enabledDrivers: ["mariadb"],
            })
        })
        beforeEach(() => reloadTestingDatabases(dataSources))

        for (const jsonString of [
            "123",
            "true",
            "false",
            "null",
            '[1,"two"]',
            '{"firstName":"Quality"}',
            '"quoted string"',
        ]) {
            it(`should preserve the JSON string ${JSON.stringify(jsonString)}`, () =>
                Promise.all(
                    dataSources.map(async (connection) => {
                        const repository = connection.getRepository(User)
                        const user = await repository.save({
                            jsonData: jsonString,
                        })

                        const loaded = await repository.findOneByOrFail({
                            id: user.id,
                        })
                        expect(loaded.jsonData).to.equal(jsonString)

                        const [raw] = await repository.query(
                            "SELECT jsonData FROM user WHERE id = ?",
                            [user.id],
                        )
                        expect(raw.jsonData).to.equal(
                            JSON.stringify(jsonString),
                        )
                    }),
                ))
        }

        it("should create table with json constraint", () =>
            Promise.all(
                dataSources.map(async (connection) => {
                    const userRepository = connection.getRepository(User)

                    await userRepository.save(newUser)

                    const savedUser = await userRepository.findOneByOrFail({
                        id: newUser.id,
                    })

                    expect(savedUser).to.not.be.null
                    expect(savedUser.jsonData).to.equal(expectedJsonString)

                    // trying to save bad json
                    // here when executing the save the value is passed to JSON.stringify(),
                    // this will ensure its json valid in mariadb so this won't break the constraint
                    try {
                        await userRepository.save(badJsonUser)
                    } catch {
                        expect.fail(
                            null,
                            null,
                            "Should have not thrown an error",
                        )
                    }

                    const dbName = connection.options.database
                    try {
                        await userRepository.query(
                            "INSERT INTO user values (?, ?)",
                            [3, badJsonUser.jsonData],
                        )
                        expect.fail(null, null, "Should have thrown an error")
                    } catch (err) {
                        expect(err).not.to.be.undefined
                        expect(err.sqlMessage).not.to.be.undefined
                        expect(err.sqlMessage).to.equal(
                            `CONSTRAINT \`user.jsonData\` failed for \`${dbName}\`.\`user\``,
                        )
                    }
                }),
            ))
    })
})
