import "reflect-metadata"
import { expect } from "chai"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { User } from "./entity/User"
import { LimitOnUpdateNotSupportedError } from "../../../../src/error/LimitOnUpdateNotSupportedError"
import { Photo } from "./entity/Photo"
import { VersionedPhoto } from "./entity/VersionedPhoto"
import { UpdateValuesMissingError } from "../../../../src/error/UpdateValuesMissingError"
import { EntityPropertyNotFoundError } from "../../../../src/error/EntityPropertyNotFoundError"
import { DriverUtils } from "../../../../src/driver/DriverUtils"

describe("query builder > update", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should perform updation correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new User()
                user.name = "Alex Messer"

                await dataSource.manager.save(user)

                await dataSource
                    .createQueryBuilder()
                    .update(User)
                    .set({ name: "Dima Zotov" })
                    .where("name = :name", { name: "Alex Messer" })
                    .execute()

                const loadedUser1 = await dataSource
                    .getRepository(User)
                    .findOneBy({ name: "Dima Zotov" })
                expect(loadedUser1).to.exist
                loadedUser1!.name.should.be.equal("Dima Zotov")

                await dataSource
                    .getRepository(User)
                    .createQueryBuilder("myUser")
                    .update()
                    .set({ name: "Muhammad Mirzoev" })
                    .where("name = :name", { name: "Dima Zotov" })
                    .execute()

                const loadedUser2 = await dataSource
                    .getRepository(User)
                    .findOneBy({ name: "Muhammad Mirzoev" })
                expect(loadedUser2).to.exist
                loadedUser2!.name.should.be.equal("Muhammad Mirzoev")
            }),
        ))

    it("should be able to use sql functions", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new User()
                user.name = "Alex Messer"

                await dataSource.manager.save(user)

                await dataSource
                    .createQueryBuilder()
                    .update(User)
                    .set({
                        name: () =>
                            dataSource.driver.options.type === "mssql"
                                ? "SUBSTRING('Dima Zotov', 1, 4)"
                                : "SUBSTR('Dima Zotov', 1, 4)",
                    })
                    .where("name = :name", {
                        name: "Alex Messer",
                    })
                    .execute()

                const loadedUser1 = await dataSource
                    .getRepository(User)
                    .findOneBy({ name: "Dima" })
                expect(loadedUser1).to.exist
                loadedUser1!.name.should.be.equal("Dima")
            }),
        ))

    it("should update and escape properly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new User()
                user.name = "Dima"
                user.likesCount = 1

                await dataSource.manager.save(user)

                const qb = dataSource.createQueryBuilder()
                await qb
                    .update(User)
                    .set({ likesCount: () => qb.escape(`likesCount`) + " + 1" })
                    // .set({ likesCount: 2 })
                    .where("likesCount = 1")
                    .execute()

                const loadedUser1 = await dataSource
                    .getRepository(User)
                    .findOneBy({ likesCount: 2 })
                expect(loadedUser1).to.exist
                loadedUser1!.name.should.be.equal("Dima")
            }),
        ))

    it("should update properties inside embeds as well", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                // save few photos
                await dataSource.manager.save(Photo, {
                    url: "1.jpg",
                    counters: {
                        likes: 2,
                        favorites: 1,
                        comments: 1,
                    },
                })
                await dataSource.manager.save(Photo, {
                    url: "2.jpg",
                    counters: {
                        likes: 0,
                        favorites: 1,
                        comments: 1,
                    },
                })

                // update photo now
                await dataSource
                    .getRepository(Photo)
                    .createQueryBuilder("photo")
                    .update()
                    .set({
                        counters: {
                            likes: 3,
                        },
                    })
                    .where({
                        counters: {
                            likes: 2,
                        },
                    })
                    .execute()

                const loadedPhoto1 = await dataSource
                    .getRepository(Photo)
                    .findOneBy({ url: "1.jpg" })
                expect(loadedPhoto1).to.exist
                loadedPhoto1!.should.be.eql({
                    id: 1,
                    url: "1.jpg",
                    counters: {
                        likes: 3,
                        favorites: 1,
                        comments: 1,
                    },
                })

                const loadedPhoto2 = await dataSource
                    .getRepository(Photo)
                    .findOneBy({ url: "2.jpg" })
                expect(loadedPhoto2).to.exist
                loadedPhoto2!.should.be.eql({
                    id: 2,
                    url: "2.jpg",
                    counters: {
                        likes: 0,
                        favorites: 1,
                        comments: 1,
                    },
                })
            }),
        ))

    // https://github.com/typeorm/typeorm/issues/13207
    it("should skip undefined properties inside embeds", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Photo)
                const { id } = await repository.save({
                    url: "1.jpg",
                    counters: { likes: 2, favorites: 3, comments: 4 },
                })

                await repository.update(id, {
                    url: undefined,
                    counters: { likes: 5, favorites: undefined },
                })

                const photo = await repository.findOneByOrFail({ id })
                expect(photo).to.deep.equal({
                    id,
                    url: "1.jpg",
                    counters: { likes: 5, favorites: 3, comments: 4 },
                })
            }),
        ))

    it("should increment the version when all values are undefined", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(VersionedPhoto)
                const { id } = await repository.save({
                    url: "1.jpg",
                    counters: { likes: 2, favorites: 3, comments: 4 },
                })

                await repository.update(id, { url: undefined })
                await repository.update(id, {
                    counters: { favorites: undefined },
                })

                const photo = await repository.findOneByOrFail({ id })
                expect(photo).to.deep.equal({
                    id,
                    url: "1.jpg",
                    counters: { likes: 2, favorites: 3, comments: 4 },
                    version: 3,
                })
            }),
        ))

    it("should perform update with limit correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user1 = new User()
                user1.name = "Alex Messer"
                const user2 = new User()
                user2.name = "Muhammad Mirzoev"
                const user3 = new User()
                user3.name = "Brad Porter"

                await dataSource.manager.save([user1, user2, user3])

                const limitNum = 2
                const nameToFind = "Dima Zotov"

                if (DriverUtils.isMySQLFamily(dataSource.driver)) {
                    await dataSource
                        .createQueryBuilder()
                        .update(User)
                        .set({ name: nameToFind })
                        .limit(limitNum)
                        .execute()

                    const loadedUsers = await dataSource
                        .getRepository(User)
                        .findBy({ name: nameToFind })
                    expect(loadedUsers).to.exist
                    loadedUsers!.length.should.be.equal(limitNum)
                } else {
                    await dataSource
                        .createQueryBuilder()
                        .update(User)
                        .set({ name: nameToFind })
                        .limit(limitNum)
                        .execute()
                        .should.be.rejectedWith(LimitOnUpdateNotSupportedError)
                }
            }),
        ))

    it("should throw error when update value is missing", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new User()
                user.name = "Alex Messer"

                await dataSource.manager.save(user)

                let error: Error | undefined
                try {
                    await dataSource
                        .createQueryBuilder()
                        .update(User)
                        .where("name = :name", { name: "Alex Messer" })
                        .execute()
                } catch (err) {
                    error = err
                }
                expect(error).to.be.an.instanceof(UpdateValuesMissingError)
            }),
        ))

    it("should throw error when update value is missing 2", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new User()
                user.name = "Alex Messer"

                await dataSource.manager.save(user)

                let error: Error | undefined
                try {
                    await dataSource
                        .createQueryBuilder(User, "user")
                        .update()
                        .where("name = :name", { name: "Alex Messer" })
                        .execute()
                } catch (err) {
                    error = err
                }
                expect(error).to.be.an.instanceof(UpdateValuesMissingError)
            }),
        ))

    it("should throw error when update property in set method is unknown", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new User()
                user.name = "Alex Messer"

                await dataSource.manager.save(user)

                let error: Error | undefined
                try {
                    await dataSource
                        .createQueryBuilder()
                        .update(User)
                        .set({ unknownProp: true } as any)
                        .where("name = :name", { name: "Alex Messer" })
                        .execute()
                } catch (err) {
                    error = err
                }
                expect(error).to.be.an.instanceof(EntityPropertyNotFoundError)
            }),
        ))

    it("should throw error when unknown property in where criteria", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new User()
                user.name = "Alex Messer"

                await dataSource.manager.save(user)

                let error: Error | undefined
                try {
                    await dataSource
                        .createQueryBuilder()
                        .update(User)
                        .set({ name: "John Doe" } as any)
                        .where({ unknownProp: "Alex Messer" })
                        .execute()
                } catch (err) {
                    error = err
                }
                expect(error).to.be.an.instanceof(EntityPropertyNotFoundError)
            }),
        ))
})
