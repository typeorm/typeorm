import "reflect-metadata"
import { expect } from "chai"
import {
    Column,
    DataSource,
    Entity,
    JoinColumn,
    OneToOne,
    PrimaryGeneratedColumn,
} from "../../../src"
import type { QueryRunner } from "../../../src/query-runner/QueryRunner"
import { Table } from "../../../src/schema-builder/table/Table"
import { TableColumn } from "../../../src/schema-builder/table/TableColumn"

@Entity()
class Profile {
    @PrimaryGeneratedColumn()
    id: number
}

@Entity()
class Customer {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string

    @Column({ unique: true })
    email: string

    @OneToOne(() => Profile)
    @JoinColumn()
    profile: Profile
}

// Regression for https://github.com/typeorm/typeorm/issues/12952
describe("PostgresQueryRunner > addColumn > unique constraint name", () => {
    let dataSource: DataSource
    let queryRunner: QueryRunner

    beforeEach(async () => {
        dataSource = new DataSource({
            type: "postgres",
            entities: [Customer, Profile],
        })
        await (dataSource as any).buildMetadatas()
        queryRunner = dataSource.createQueryRunner("master")
        queryRunner.enableSqlMemory()
    })

    afterEach(async () => {
        queryRunner.disableSqlMemory()
        await queryRunner.release()
    })

    it("should use the metadata constraint name for a one-to-one join column", async () => {
        const metadata = dataSource.getMetadata(Customer)
        const relationUnique = metadata.uniques.find(
            (unique) => unique.columns[0]?.databaseName === "profileId",
        )
        expect(relationUnique?.name).to.match(/^REL_/)

        const table = new Table({
            name: "customer",
            columns: [
                new TableColumn({
                    name: "id",
                    type: "integer",
                    isPrimary: true,
                }),
                new TableColumn({ name: "name", type: "varchar" }),
                new TableColumn({ name: "email", type: "varchar" }),
            ],
        })
        const column = new TableColumn({
            name: "profileId",
            type: "integer",
            isUnique: true,
            isNullable: true,
        })

        await queryRunner.addColumn(table, column)

        const upQueries = queryRunner
            .getMemorySql()
            .upQueries.map((query) => query.query)
        expect(upQueries).to.include(
            `ALTER TABLE "customer" ADD CONSTRAINT "${relationUnique!.name}" UNIQUE ("profileId")`,
        )
        expect(upQueries.some((query) => query.includes("UQ_"))).to.be.false
    })

    it("should fall back to uniqueConstraintName for a plain unique column", async () => {
        const table = new Table({
            name: "customer",
            columns: [
                new TableColumn({
                    name: "id",
                    type: "integer",
                    isPrimary: true,
                }),
                new TableColumn({ name: "name", type: "varchar" }),
                new TableColumn({
                    name: "profileId",
                    type: "integer",
                    isUnique: true,
                }),
            ],
        })
        const column = new TableColumn({
            name: "email",
            type: "varchar",
            isUnique: true,
            isNullable: true,
        })
        const expectedName = dataSource.namingStrategy.uniqueConstraintName(
            table,
            ["email"],
        )
        expect(expectedName).to.match(/^UQ_/)

        await queryRunner.addColumn(table, column)

        const upQueries = queryRunner
            .getMemorySql()
            .upQueries.map((query) => query.query)
        expect(upQueries).to.include(
            `ALTER TABLE "customer" ADD CONSTRAINT "${expectedName}" UNIQUE ("email")`,
        )
    })
})
