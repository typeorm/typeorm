import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Group } from "./entity/Group"
import { User } from "./entity/User"

// fix for issue https://github.com/typeorm/typeorm/issues/11682
describe("relations > join table with a column shared by both foreign keys", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [User, Group],
            schemaCreate: true,
            dropSchema: true,
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    const seed = async (dataSource: DataSource) => {
        // ids repeat across tenants, only the tenant tells the rows apart
        const groups = await dataSource.manager.save(Group, [
            { tenantId: 1, id: 10 },
            { tenantId: 1, id: 11 },
            { tenantId: 2, id: 10 },
        ])
        await dataSource.manager.save(User, [
            { tenantId: 1, id: 1, groups: [groups[0], groups[1]] },
            { tenantId: 2, id: 1, groups: [groups[2]] },
        ])
    }

    const toIds = (entities: { tenantId: number; id: number }[]) =>
        entities
            .map(({ tenantId, id }) => `${tenantId}-${id}`)
            .sort((a, b) => a.localeCompare(b))

    it("should create the shared column once and use it in both foreign keys", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await using queryRunner = dataSource.createQueryRunner()
                const table = await queryRunner.getTable("user_groups")

                expect(
                    table!.columns.map((column) => column.name),
                ).to.have.members(["tenant_id", "user_id", "group_id"])
                expect(
                    table!.primaryColumns.map((column) => column.name),
                ).to.have.members(["tenant_id", "user_id", "group_id"])

                const foreignKeys = table!.foreignKeys.map((foreignKey) =>
                    foreignKey.columnNames
                        .map(
                            (name, index) =>
                                `${name}:${foreignKey.referencedColumnNames[index]}`,
                        )
                        .sort((a, b) => a.localeCompare(b)),
                )
                expect(foreignKeys).to.have.deep.members([
                    ["tenant_id:tenantId", "user_id:id"],
                    ["group_id:id", "tenant_id:tenantId"],
                ])
            }),
        ))

    it("should not detect schema changes after the table is created", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const sqlInMemory = await dataSource.driver
                    .createSchemaBuilder()
                    .log()
                expect(sqlInMemory.upQueries).to.be.empty
            }),
        ))

    for (const relationLoadStrategy of ["join", "query"] as const) {
        it(`should save and load both sides with the "${relationLoadStrategy}" strategy`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await seed(dataSource)

                    const user = await dataSource.manager.findOneOrFail(User, {
                        where: { tenantId: 1, id: 1 },
                        relations: { groups: true },
                        relationLoadStrategy,
                    })
                    expect(toIds(user.groups)).to.eql(["1-10", "1-11"])

                    const group = await dataSource.manager.findOneOrFail(
                        Group,
                        {
                            where: { tenantId: 2, id: 10 },
                            relations: { users: true },
                            relationLoadStrategy,
                        },
                    )
                    expect(toIds(group.users)).to.eql(["2-1"])
                }),
            ))
    }

    it("should remove only the unlinked row", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await seed(dataSource)

                const user = await dataSource.manager.findOneOrFail(User, {
                    where: { tenantId: 1, id: 1 },
                    relations: { groups: true },
                })
                user.groups = user.groups.filter((group) => group.id !== 10)
                await dataSource.manager.save(user)

                const users = await dataSource.manager.find(User, {
                    relations: { groups: true },
                    order: { tenantId: "ASC" },
                })
                expect(users.map((user) => toIds(user.groups))).to.eql([
                    ["1-11"],
                    ["2-10"],
                ])
            }),
        ))

    it("should add and remove links with the relation query builder", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await seed(dataSource)

                const groups = dataSource
                    .createQueryBuilder()
                    .relation(User, "groups")
                    .of({ tenantId: 1, id: 1 })
                await groups.remove({ tenantId: 1, id: 10 })
                expect(toIds(await groups.loadMany())).to.eql(["1-11"])

                await groups.add({ tenantId: 1, id: 10 })
                expect(toIds(await groups.loadMany())).to.eql(["1-10", "1-11"])
            }),
        ))

    it("should not share the columns when both sides use only the same names", () =>
        dataSources.forEach((dataSource) => {
            expect(
                dataSource
                    .getMetadata("user_friends")
                    .columns.map((column) => column.databaseName),
            ).to.have.members(["tenantId_1", "id_1", "tenantId_2", "id_2"])
        }))

    it("should not share the columns when their names are generated", () =>
        dataSources.forEach((dataSource) => {
            expect(
                dataSource
                    .getMetadata("user_followers")
                    .columns.map((column) => column.databaseName),
            ).to.have.members([
                "userTenantId_1",
                "userId_1",
                "userTenantId_2",
                "userId_2",
            ])
        }))

    it("should not share a column when a generated name on the inverse side is the same", () =>
        dataSources.forEach((dataSource) => {
            expect(
                dataSource
                    .getMetadata("user_owned_groups")
                    .columns.map((column) => column.databaseName),
            ).to.have.members(["groupId_1", "user_id", "groupId_2", "groupId"])
        }))

    it("should not share a column when a generated name on the owner side is the same", () =>
        dataSources.forEach((dataSource) => {
            expect(
                dataSource
                    .getMetadata("user_muted_groups")
                    .columns.map((column) => column.databaseName),
            ).to.have.members(["userId_1", "userId", "userId_2", "group_id"])
        }))

    it("should not share a column when a generated suffix makes another name the same", () =>
        dataSources.forEach((dataSource) => {
            expect(
                dataSource
                    .getMetadata("user_blocked_users")
                    .columns.map((column) => column.databaseName),
            ).to.have.members([
                "userId_2_1",
                "userId_1",
                "userId_2_2",
                "userId_2",
            ])
        }))
})
