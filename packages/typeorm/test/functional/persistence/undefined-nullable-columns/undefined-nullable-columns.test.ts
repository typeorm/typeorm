import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { User } from "./entity/User"

// GitHub issue #11419
describe("persistence > undefined nullable columns", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [User],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const createUser = (dataSource: DataSource) =>
        dataSource.manager.save(User, {
            id: 1,
            name: "Ada",
            nickname: "ada",
            password: "secret",
            profile: { city: "Rome", phone: "555" },
        })

    const loadUser = (dataSource: DataSource) =>
        dataSource
            .getRepository(User)
            .createQueryBuilder("user")
            .addSelect("user.password")
            .withDeleted()
            .getOneOrFail()

    it("should keep a select: false column when a loaded entity is saved repeatedly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await createUser(dataSource)

                const user = await dataSource.manager.findOneByOrFail(User, {
                    id: 1,
                })
                user.name = "Grace"
                await dataSource.manager.save(user)

                user.name = "Edsger"
                await dataSource.manager.save(user)

                const reloaded = await loadUser(dataSource)
                expect(reloaded.name).to.equal("Edsger")
                expect(reloaded.password).to.equal("secret")
                expect(user.password).to.equal(undefined)
            }),
        ))

    it("should keep omitted columns when the result of a partial save is saved again", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await createUser(dataSource)

                const user = await dataSource.manager.save(User, {
                    id: 1,
                    name: "Grace",
                    profile: { city: "Paris" },
                })
                await dataSource.manager.save(User, { ...user, name: "Edsger" })

                const reloaded = await loadUser(dataSource)
                expect(reloaded).to.deep.include({
                    name: "Edsger",
                    nickname: "ada",
                    password: "secret",
                })
                expect(reloaded.profile).to.deep.equal({
                    city: "Paris",
                    phone: "555",
                })
            }),
        ))

    it("should keep omitted columns when a soft-removed and recovered entity is saved", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await createUser(dataSource)

                const user = await dataSource.manager.findOneByOrFail(User, {
                    id: 1,
                })
                await dataSource.manager.softRemove(user)
                await dataSource.manager.recover(user)
                await dataSource.manager.save(user)

                const reloaded = await loadUser(dataSource)
                expect(reloaded.password).to.equal("secret")
            }),
        ))

    it("should set omitted columns to null after an insert", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = await dataSource.manager.save(User, {
                    id: 1,
                    name: "Ada",
                    profile: { city: "Rome" },
                })

                expect(user.nickname).to.equal(null)
                expect(user.password).to.equal(null)
                expect(user.profile.phone).to.equal(null)
            }),
        ))
})
