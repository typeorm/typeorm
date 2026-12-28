import "reflect-metadata"
import { expect } from "chai"
import { DataSource } from "../../../../../src/data-source/DataSource"
import type { SqlServerDataSourceOptions } from "../../../../../src/driver/sqlserver/SqlServerDataSourceOptions"
import {
    closeTestingConnections,
    createTestingConnections,
} from "../../../../utils/test-utils"
import { User } from "./entity/User"
import { UserName } from "./entity/UserName"

// https://github.com/typeorm/typeorm/issues/5575
describe("schema builder > collation > case-sensitive database", () => {
    const database = "caseSensitiveDatabase"
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            enabledDrivers: ["mssql"],
        })
    })
    after(() => closeTestingConnections(dataSources))

    it("should synchronize and load views", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const queryRunner = dataSource.createQueryRunner()
                await queryRunner.dropDatabase(database, true)
                await queryRunner.query(
                    `CREATE DATABASE "${database}" COLLATE Latin1_General_CS_AS`,
                )

                const caseSensitiveDataSource = new DataSource({
                    ...(dataSource.options as SqlServerDataSourceOptions),
                    database,
                    entities: [User, UserName],
                    synchronize: true,
                })

                try {
                    await caseSensitiveDataSource.initialize()

                    const caseSensitiveQueryRunner =
                        caseSensitiveDataSource.createQueryRunner()
                    const view =
                        await caseSensitiveQueryRunner.getView("user_name")
                    await caseSensitiveQueryRunner.release()

                    expect(view!.expression).to.equal(
                        `SELECT "name" FROM "user"`,
                    )

                    const sqlInMemory = await caseSensitiveDataSource.driver
                        .createSchemaBuilder()
                        .log()
                    expect(sqlInMemory.upQueries).to.be.empty
                } finally {
                    if (caseSensitiveDataSource.isInitialized) {
                        await caseSensitiveDataSource.destroy()
                    }
                    await queryRunner.dropDatabase(database)
                    await queryRunner.release()
                }
            }),
        ))
})
