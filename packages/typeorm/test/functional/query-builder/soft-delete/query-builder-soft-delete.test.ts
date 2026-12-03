import "../../../utils/test-setup"
import { expect } from "chai"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import type { DataSource } from "../../../../src/data-source/DataSource"
import { User } from "./entity/User"
import { LimitOnUpdateNotSupportedError } from "../../../../src/error/LimitOnUpdateNotSupportedError"
import {
    Not,
    IsNull,
    Brackets,
    NotBrackets,
    TypeORMError,
} from "../../../../src"
import { MissingDeleteDateColumnError } from "../../../../src/error/MissingDeleteDateColumnError"
import { UserWithoutDeleteDate } from "./entity/UserWithoutDeleteDate"
import { Photo } from "./entity/Photo"
import { Document } from "./entity/Document"
import { DriverUtils } from "../../../../src/driver/DriverUtils"

describe("query builder > soft-delete", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should perform soft deletion and recovery correctly", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new User()
                user.name = "Alex Messer"

                await dataSource.manager.save(user)

                await dataSource
                    .createQueryBuilder()
                    .softDelete()
                    .from(User)
                    .where("name = :name", { name: "Alex Messer" })
                    .execute()

                const loadedUser1 = await dataSource
                    .getRepository(User)
                    .findOne({
                        where: {
                            name: "Alex Messer",
                        },
                        withDeleted: true,
                    })
                expect(loadedUser1).to.exist
                expect(loadedUser1!.deletedAt).to.be.instanceof(Date)

                await dataSource
                    .getRepository(User)
                    .createQueryBuilder()
                    .restore()
                    .from(User)
                    .where("name = :name", { name: "Alex Messer" })
                    .execute()

                const loadedUser2 = await dataSource
                    .getRepository(User)
                    .findOneBy({ name: "Alex Messer" })
                expect(loadedUser2).to.exist
                expect(loadedUser2!.deletedAt).to.be.equals(null)
            }),
        ))

    it("should soft-delete and restore properties inside embeds as well", () =>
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

                // soft-delete photo now
                await dataSource
                    .getRepository(Photo)
                    .createQueryBuilder("photo")
                    .softDelete()
                    .where({
                        counters: {
                            likes: 2,
                        },
                    })
                    .execute()

                const loadedPhoto1 = await dataSource
                    .getRepository(Photo)
                    .findOneBy({ url: "1.jpg" })
                expect(loadedPhoto1).to.be.null

                const loadedPhoto2 = await dataSource
                    .getRepository(Photo)
                    .findOneBy({ url: "2.jpg" })
                loadedPhoto2!.should.be.eql({
                    id: 2,
                    url: "2.jpg",
                    deletedAt: null,
                    counters: {
                        likes: 0,
                        favorites: 1,
                        comments: 1,
                        deletedAt: null,
                    },
                })

                // restore photo now
                await dataSource
                    .getRepository(Photo)
                    .createQueryBuilder("photo")
                    .restore()
                    .where({
                        counters: {
                            likes: 2,
                        },
                    })
                    .execute()

                const restoredPhoto2 = await dataSource
                    .getRepository(Photo)
                    .findOneBy({ url: "1.jpg" })
                restoredPhoto2!.should.be.eql({
                    id: 1,
                    url: "1.jpg",
                    deletedAt: null,
                    counters: {
                        likes: 2,
                        favorites: 1,
                        comments: 1,
                        deletedAt: null,
                    },
                })
            }),
        ))

    it("should perform soft delete with limit correctly", () =>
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

                if (DriverUtils.isMySQLFamily(dataSource.driver)) {
                    await dataSource
                        .createQueryBuilder()
                        .softDelete()
                        .from(User)
                        .limit(limitNum)
                        .execute()

                    const loadedUsers = await dataSource
                        .getRepository(User)
                        .find({
                            where: {
                                deletedAt: Not(IsNull()),
                            },
                            withDeleted: true,
                        })
                    expect(loadedUsers).to.exist
                    loadedUsers!.length.should.be.equal(limitNum)
                } else {
                    await dataSource
                        .createQueryBuilder()
                        .softDelete()
                        .from(User)
                        .limit(limitNum)
                        .execute()
                        .should.be.rejectedWith(LimitOnUpdateNotSupportedError)
                }
            }),
        ))

    it("should perform restory with limit correctly", () =>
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

                if (DriverUtils.isMySQLFamily(dataSource.driver)) {
                    await dataSource
                        .createQueryBuilder()
                        .softDelete()
                        .from(User)
                        .execute()

                    await dataSource
                        .createQueryBuilder()
                        .restore()
                        .from(User)
                        .limit(limitNum)
                        .execute()

                    const loadedUsers = await dataSource
                        .getRepository(User)
                        .find()
                    expect(loadedUsers).to.exist
                    loadedUsers!.length.should.be.equal(limitNum)
                } else {
                    await dataSource
                        .createQueryBuilder()
                        .restore()
                        .from(User)
                        .limit(limitNum)
                        .execute()
                        .should.be.rejectedWith(LimitOnUpdateNotSupportedError)
                }
            }),
        ))

    it("should throw error when delete date column is missing", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const user = new UserWithoutDeleteDate()
                user.name = "Alex Messer"

                await dataSource.manager.save(user)

                let error1: Error | undefined
                try {
                    await dataSource
                        .createQueryBuilder()
                        .softDelete()
                        .from(UserWithoutDeleteDate)
                        .where("name = :name", { name: "Alex Messer" })
                        .execute()
                } catch (err) {
                    error1 = err
                }
                expect(error1).to.be.an.instanceof(MissingDeleteDateColumnError)

                let error2: Error | undefined
                try {
                    await dataSource
                        .createQueryBuilder()
                        .restore()
                        .from(UserWithoutDeleteDate)
                        .where("name = :name", { name: "Alex Messer" })
                        .execute()
                } catch (err) {
                    error2 = err
                }
                expect(error2).to.be.an.instanceof(MissingDeleteDateColumnError)
            }),
        ))

    it("should find with soft deleted relations", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const photoRepository = dataSource.getRepository(Photo)
                const userRepository = dataSource.getRepository(User)

                const photo1 = new Photo()
                photo1.url = "image-1.jpg"

                const photo2 = new Photo()
                photo2.url = "image-2.jpg"

                const user1 = new User()
                user1.name = "user-1"
                user1.picture = photo1

                const user2 = new User()
                user2.name = "user-2"
                user2.picture = photo2

                await photoRepository.save(photo1)
                await photoRepository.save(photo2)
                await userRepository.save(user1)
                await userRepository.save(user2)

                const users = await userRepository.find({
                    relations: { picture: true },
                })

                expect(users[0].picture.deletedAt).to.equal(null)
                expect(users[1].picture.deletedAt).to.equal(null)

                await photoRepository.softDelete({
                    id: photo1.id,
                })

                const usersWithSoftDelete = await userRepository.find({
                    withDeleted: true,
                    relations: { picture: true },
                })

                expect(usersWithSoftDelete[0].picture.deletedAt).to.not.equal(
                    null,
                )
                expect(usersWithSoftDelete[1].picture.deletedAt).to.equal(null)
            }),
        ))

    // https://github.com/typeorm/typeorm/issues/13004
    it("should not overwrite already soft-deleted rows when using OR conditions or whereEntity", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Document)
                // Save individually: Spanner's ReturningResultsEntityUpdator overwrites
                // insertResult.raw with insertResult.raw[0] inside the per-entity map
                // loop, assigning the first row's generated id to every bulk-saved item.
                const deleted = await repository.save({ title: "deleted" })
                const live1 = await repository.save({ title: "live-1" })
                const live2 = await repository.save({ title: "live-2" })

                await repository.softDelete(deleted.id)
                const deletedBefore = await repository.findOneOrFail({
                    where: { id: deleted.id },
                    withDeleted: true,
                })
                expect(deletedBefore.version).to.equal(2)
                expect(deletedBefore.deletedAt).to.be.instanceof(Date)

                // whereEntity builds OR-chained ID clauses
                await dataSource
                    .createQueryBuilder()
                    .softDelete()
                    .from(Document)
                    .whereEntity([deleted, live1])
                    .updateEntity(dataSource.driver.options.type !== "spanner")
                    .execute()

                const [deletedAfterEntity, live1After] = await Promise.all([
                    repository.findOneOrFail({
                        where: { id: deleted.id },
                        withDeleted: true,
                    }),
                    repository.findOneOrFail({
                        where: { id: live1.id },
                        withDeleted: true,
                    }),
                ])
                expect(deletedAfterEntity.version).to.equal(2)
                expect(deletedAfterEntity.deletedAt).to.deep.equal(
                    deletedBefore.deletedAt,
                )
                expect(live1After.version).to.equal(2)
                expect(live1After.deletedAt).to.be.instanceof(Date)

                // orWhere + Brackets / NotBrackets
                await dataSource
                    .createQueryBuilder()
                    .softDelete()
                    .from(Document)
                    .where(
                        new Brackets((qb) => {
                            qb.where("title = :t1", {
                                t1: "deleted",
                            }).orWhere("title = :t2", { t2: "live-1" })
                        }),
                    )
                    .orWhere(
                        new NotBrackets((qb) => {
                            qb.where("title <> :t3", { t3: "live-2" })
                        }),
                    )
                    .execute()

                const [deletedAfterOr, live1AfterOr, live2AfterOr] =
                    await Promise.all([
                        repository.findOneOrFail({
                            where: { id: deleted.id },
                            withDeleted: true,
                        }),
                        repository.findOneOrFail({
                            where: { id: live1.id },
                            withDeleted: true,
                        }),
                        repository.findOneOrFail({
                            where: { id: live2.id },
                            withDeleted: true,
                        }),
                    ])
                expect(deletedAfterOr.version).to.equal(2)
                expect(live1AfterOr.version).to.equal(2)
                expect(live2AfterOr.version).to.equal(2)
                expect(live2AfterOr.deletedAt).to.be.instanceof(Date)
            }),
        ))

    // https://github.com/typeorm/typeorm/issues/13004
    it("should not touch live rows when restoring with OR conditions or whereEntity", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Document)
                const live = await repository.save({ title: "live" })
                const deleted1 = await repository.save({ title: "deleted-1" })
                const deleted2 = await repository.save({ title: "deleted-2" })

                await repository.softDelete([deleted1.id, deleted2.id])

                // restore() with where("...").orWhere("...")
                await dataSource
                    .createQueryBuilder()
                    .restore()
                    .from(Document)
                    .where("title = :t1", { t1: "live" })
                    .orWhere("title = :t2", { t2: "deleted-1" })
                    .execute()

                const [liveAfterOr, deleted1AfterOr] = await Promise.all([
                    repository.findOneOrFail({
                        where: { id: live.id },
                        withDeleted: true,
                    }),
                    repository.findOneOrFail({
                        where: { id: deleted1.id },
                        withDeleted: true,
                    }),
                ])
                expect(liveAfterOr.version).to.equal(1)
                expect(liveAfterOr.deletedAt).to.equal(null)
                expect(deleted1AfterOr.version).to.equal(3)
                expect(deleted1AfterOr.deletedAt).to.equal(null)

                // restore() with whereEntity([live, deleted2])
                await dataSource
                    .createQueryBuilder()
                    .restore()
                    .from(Document)
                    .whereEntity([live, deleted2])
                    .updateEntity(dataSource.driver.options.type !== "spanner")
                    .execute()

                const [liveAfterEntity, deleted2AfterEntity] =
                    await Promise.all([
                        repository.findOneOrFail({
                            where: { id: live.id },
                            withDeleted: true,
                        }),
                        repository.findOneOrFail({
                            where: { id: deleted2.id },
                            withDeleted: true,
                        }),
                    ])
                expect(liveAfterEntity.version).to.equal(1)
                expect(liveAfterEntity.deletedAt).to.equal(null)
                expect(deleted2AfterEntity.version).to.equal(3)
                expect(deleted2AfterEntity.deletedAt).to.equal(null)
            }),
        ))

    // https://github.com/typeorm/typeorm/issues/13004
    it("should reject empty criteria in softDelete() and restore() instead of affecting all rows", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const repository = dataSource.getRepository(Document)
                const doc1 = await repository.save({ title: "first" })
                const doc2 = await repository.save({ title: "second" })

                const emptyCriteria = [{}, [], new Brackets(() => {})]

                for (const criteria of emptyCriteria) {
                    await dataSource
                        .createQueryBuilder()
                        .softDelete()
                        .from(Document)
                        .where(criteria)
                        .execute()
                        .should.be.rejectedWith(
                            TypeORMError,
                            /Empty criteria\(s\) are not allowed for the soft-delete operation/,
                        )
                }

                // all rows must remain live
                const liveRows = await repository.find()
                expect(liveRows).to.have.length(2)

                // soft-delete doc1 and verify restore() also rejects empty criteria
                await repository.softDelete(doc1.id)

                for (const criteria of emptyCriteria) {
                    await dataSource
                        .createQueryBuilder()
                        .restore()
                        .from(Document)
                        .where(criteria)
                        .execute()
                        .should.be.rejectedWith(
                            TypeORMError,
                            /Empty criteria\(s\) are not allowed for the restore operation/,
                        )
                }

                const doc1After = await repository.findOneOrFail({
                    where: { id: doc1.id },
                    withDeleted: true,
                })
                const doc2After = await repository.findOneOrFail({
                    where: { id: doc2.id },
                    withDeleted: true,
                })
                expect(doc1After.deletedAt).to.be.instanceof(Date)
                expect(doc2After.deletedAt).to.equal(null)
            }),
        ))

    // https://github.com/typeorm/typeorm/issues/13004
    it("should not mutate wheres or duplicate the delete-date guard on repeated getQuery/getSql calls", () => {
        for (const dataSource of dataSources) {
            const softDeleteQb = dataSource
                .createQueryBuilder()
                .softDelete()
                .from(Document)
                .where("title = :title", { title: "a" })

            const softDeleteQuery1 = softDeleteQb.getQuery()
            const softDeleteQuery2 = softDeleteQb.getQuery()
            const softDeleteSql = softDeleteQb.getSql()
            const [softDeleteParamSql] = softDeleteQb.getQueryAndParameters()

            expect(softDeleteQb.expressionMap.wheres).to.have.length(1)
            expect(softDeleteQuery2).to.equal(softDeleteQuery1)
            expect(softDeleteParamSql).to.equal(softDeleteSql)
            expect(softDeleteQuery1.match(/IS NULL/g) ?? []).to.have.length(1)
            expect(softDeleteSql.match(/IS NULL/g) ?? []).to.have.length(1)

            const restoreQb = dataSource
                .createQueryBuilder()
                .restore()
                .from(Document)
                .where("title = :title", { title: "a" })

            const restoreQuery1 = restoreQb.getQuery()
            const restoreQuery2 = restoreQb.getQuery()
            const restoreSql = restoreQb.getSql()
            const [restoreParamSql] = restoreQb.getQueryAndParameters()

            expect(restoreQb.expressionMap.wheres).to.have.length(1)
            expect(restoreQuery2).to.equal(restoreQuery1)
            expect(restoreParamSql).to.equal(restoreSql)
            expect(restoreQuery1.match(/IS NOT NULL/g) ?? []).to.have.length(1)
            expect(restoreSql.match(/IS NOT NULL/g) ?? []).to.have.length(1)
        }
    })
})
