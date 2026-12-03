import "reflect-metadata"
import { expect } from "chai"
import {
    Brackets,
    ChildEntity,
    Column,
    DataSource,
    DeleteDateColumn,
    Entity,
    NotBrackets,
    PrimaryGeneratedColumn,
    TableInheritance,
    TypeORMError,
} from "../../../src"
import type { DataSourceOptions } from "../../../src"
import { MissingDeleteDateColumnError } from "../../../src/error/MissingDeleteDateColumnError"

@Entity({ name: "custom_documents" })
class CustomDocument {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @DeleteDateColumn({ name: "deleted_at" })
    deletedAt: Date | null
}

@Entity({ name: "plain_items" })
class PlainItem {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string
}

@Entity({ name: "sti_contents" })
@TableInheritance({ column: { type: "varchar", name: "type" } })
abstract class StiContent {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @DeleteDateColumn({ name: "deleted_at" })
    deletedAt: Date | null
}

@ChildEntity()
class StiArticle extends StiContent {}

class MetadataOnlyDataSource extends DataSource {
    async loadMetadatas(): Promise<void> {
        await this.buildMetadatas()
    }
}

async function createMetadataDataSource(
    type: "postgres" | "mysql" | "mssql" | "sqljs",
): Promise<DataSource> {
    const entities = [CustomDocument, PlainItem, StiContent, StiArticle]
    const options: DataSourceOptions =
        type === "sqljs"
            ? { type, entities }
            : { type, database: "test", entities }
    const dataSource = new MetadataOnlyDataSource(options)
    await dataSource.loadMetadatas()
    return dataSource
}

describe("query builder > SoftDeleteQueryBuilder unit", () => {
    it("should group OR conditions before appending delete-date guard across dialects", async () => {
        const cases: Array<{
            type: "postgres" | "mysql" | "mssql" | "sqljs"
            expectedSoftDelete: string
            expectedRestore: string
        }> = [
            {
                type: "postgres",
                expectedSoftDelete:
                    'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NULL )',
                expectedRestore:
                    'UPDATE "custom_documents" SET "deleted_at" = NULL WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NOT NULL )',
            },
            {
                type: "mysql",
                expectedSoftDelete:
                    "UPDATE `custom_documents` SET `deleted_at` = CURRENT_TIMESTAMP WHERE ( `title` = :t1 OR `title` = :t2 ) AND ( `deleted_at` IS NULL )",
                expectedRestore:
                    "UPDATE `custom_documents` SET `deleted_at` = NULL WHERE ( `title` = :t1 OR `title` = :t2 ) AND ( `deleted_at` IS NOT NULL )",
            },
            {
                type: "mssql",
                expectedSoftDelete:
                    'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NULL )',
                expectedRestore:
                    'UPDATE "custom_documents" SET "deleted_at" = NULL WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NOT NULL )',
            },
            {
                type: "sqljs",
                expectedSoftDelete:
                    'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NULL )',
                expectedRestore:
                    'UPDATE "custom_documents" SET "deleted_at" = NULL WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NOT NULL )',
            },
        ]

        for (const { type, expectedSoftDelete, expectedRestore } of cases) {
            const dataSource = await createMetadataDataSource(type)

            const softDeleteQuery = dataSource
                .createQueryBuilder()
                .softDelete()
                .from(CustomDocument)
                .where("title = :t1", { t1: "a" })
                .orWhere("title = :t2", { t2: "b" })
                .getQuery()
            expect(softDeleteQuery).to.equal(expectedSoftDelete)

            const restoreQuery = dataSource
                .createQueryBuilder()
                .restore()
                .from(CustomDocument)
                .where("title = :t1", { t1: "a" })
                .orWhere("title = :t2", { t2: "b" })
                .getQuery()
            expect(restoreQuery).to.equal(expectedRestore)
        }
    })

    it("should group whereEntity, Brackets, and NotBrackets conditions before the guard", async () => {
        const dataSource = await createMetadataDataSource("postgres")
        const d1 = Object.assign(new CustomDocument(), { id: 1 })
        const d2 = Object.assign(new CustomDocument(), { id: 2 })

        const whereEntitySql = dataSource
            .createQueryBuilder()
            .softDelete()
            .from(CustomDocument)
            .whereEntity([d1, d2])
            .getQuery()
        expect(whereEntitySql).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( "id" = :orm_param_0 OR "id" = :orm_param_1 ) AND ( "deleted_at" IS NULL )',
        )

        const bracketsSql = dataSource
            .createQueryBuilder()
            .softDelete()
            .from(CustomDocument)
            .where(
                new Brackets((qb) => {
                    qb.where("title = :t1", { t1: "a" }).orWhere(
                        "title = :t2",
                        { t2: "b" },
                    )
                }),
            )
            .orWhere("title = :t3", { t3: "c" })
            .getQuery()
        expect(bracketsSql).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( ("title" = :t1 OR "title" = :t2) OR "title" = :t3 ) AND ( "deleted_at" IS NULL )',
        )

        const notBracketsSql = dataSource
            .createQueryBuilder()
            .restore()
            .from(CustomDocument)
            .where(
                new NotBrackets((qb) => {
                    qb.where("title = :t1", { t1: "a" })
                }),
            )
            .orWhere("title = :t2", { t2: "b" })
            .getQuery()
        expect(notBracketsSql).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = NULL WHERE ( NOT("title" = :t1) OR "title" = :t2 ) AND ( "deleted_at" IS NOT NULL )',
        )
    })

    it("should emit bare delete-date guard without extra parentheses when no WHERE is provided", async () => {
        const dataSource = await createMetadataDataSource("postgres")

        const softDeleteSql = dataSource
            .createQueryBuilder()
            .softDelete()
            .from(CustomDocument)
            .getQuery()
        expect(softDeleteSql).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE "deleted_at" IS NULL',
        )

        const restoreSql = dataSource
            .createQueryBuilder()
            .restore()
            .from(CustomDocument)
            .getQuery()
        expect(restoreSql).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = NULL WHERE "deleted_at" IS NOT NULL',
        )
    })

    it("should not prefix delete-date column with table alias when built from aliased repository query builder", async () => {
        const dataSource = await createMetadataDataSource("postgres")

        const softDeleteQb = dataSource
            .getRepository(CustomDocument)
            .createQueryBuilder("doc")
            .softDelete()
            .where("title = :t1", { t1: "a" })
            .orWhere("title = :t2", { t2: "b" })

        expect(softDeleteQb.expressionMap.mainAlias!.name).to.equal("doc")
        expect(softDeleteQb.getQuery()).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NULL )',
        )

        const restoreQb = dataSource
            .getRepository(CustomDocument)
            .createQueryBuilder("doc")
            .restore()
            .where("title = :t1", { t1: "a" })
            .orWhere("title = :t2", { t2: "b" })

        expect(restoreQb.expressionMap.mainAlias!.name).to.equal("doc")
        expect(restoreQb.getQuery()).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = NULL WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NOT NULL )',
        )
    })

    it("should combine grouped WHERE, delete-date guard, and STI discriminator condition", async () => {
        const dataSource = await createMetadataDataSource("postgres")

        const softDeleteSql = dataSource
            .createQueryBuilder()
            .softDelete()
            .from(StiArticle)
            .where("title = :t1", { t1: "a" })
            .orWhere("title = :t2", { t2: "b" })
            .getQuery()

        expect(softDeleteSql).to.equal(
            'UPDATE "sti_contents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NULL ) AND ( "type" IN (:...discriminatorColumnValues) )',
        )

        const restoreSql = dataSource
            .createQueryBuilder()
            .restore()
            .from(StiArticle)
            .where("title = :t1", { t1: "a" })
            .orWhere("title = :t2", { t2: "b" })
            .getQuery()

        expect(restoreSql).to.equal(
            'UPDATE "sti_contents" SET "deleted_at" = NULL WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NOT NULL ) AND ( "type" IN (:...discriminatorColumnValues) )',
        )
    })

    it("should reject empty criteria for both softDelete() and restore()", async () => {
        const dataSource = await createMetadataDataSource("postgres")

        for (const op of ["softDelete", "restore"] as const) {
            const expectedOp = op === "softDelete" ? "soft-delete" : "restore"
            const buildQuery = () => {
                const qb = dataSource.createQueryBuilder()
                return (
                    op === "softDelete" ? qb.softDelete() : qb.restore()
                ).from(CustomDocument)
            }

            expect(() => buildQuery().where({}).getQuery()).to.throw(
                TypeORMError,
                `Empty criteria(s) are not allowed for the ${expectedOp} operation`,
            )

            expect(() => buildQuery().where([]).getQuery()).to.throw(
                TypeORMError,
                `Empty criteria(s) are not allowed for the ${expectedOp} operation`,
            )

            expect(() =>
                buildQuery()
                    .where(new Brackets(() => {}))
                    .getQuery(),
            ).to.throw(
                TypeORMError,
                `Empty criteria(s) are not allowed for the ${expectedOp} operation`,
            )
        }
    })

    it("should not mutate expressionMap.wheres on repeated getQuery/getSql/getQueryAndParameters calls", async () => {
        const dataSource = await createMetadataDataSource("postgres")

        const softDeleteQb = dataSource
            .createQueryBuilder()
            .softDelete()
            .from(CustomDocument)
            .where("title = :t1", { t1: "a" })

        const initialWheresLength = softDeleteQb.expressionMap.wheres.length
        const q1 = softDeleteQb.getQuery()
        const q2 = softDeleteQb.getQuery()
        const sql1 = softDeleteQb.getSql()
        const [sql2] = softDeleteQb.getQueryAndParameters()

        expect(softDeleteQb.expressionMap.wheres).to.have.length(
            initialWheresLength,
        )
        expect(q2).to.equal(q1)
        expect(sql1).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( "title" = $1 ) AND ( "deleted_at" IS NULL )',
        )
        expect(sql2).to.equal(sql1)

        // Adding another OR clause after getQuery() must still group cleanly with one guard
        softDeleteQb.orWhere("title = :t2", { t2: "b" })
        expect(softDeleteQb.expressionMap.wheres).to.have.length(
            initialWheresLength + 1,
        )
        expect(softDeleteQb.getQuery()).to.equal(
            'UPDATE "custom_documents" SET "deleted_at" = CURRENT_TIMESTAMP WHERE ( "title" = :t1 OR "title" = :t2 ) AND ( "deleted_at" IS NULL )',
        )

        // Also verify restore() with no user WHERE clauses
        const restoreQb = dataSource
            .createQueryBuilder()
            .restore()
            .from(CustomDocument)
        expect(restoreQb.expressionMap.wheres).to.have.length(0)
        const r1 = restoreQb.getQuery()
        const r2 = restoreQb.getQuery()
        expect(restoreQb.expressionMap.wheres).to.have.length(0)
        expect(r2).to.equal(r1)
    })

    it("should still throw MissingDeleteDateColumnError when entity has no delete date column", async () => {
        const dataSource = await createMetadataDataSource("postgres")

        expect(() =>
            dataSource
                .createQueryBuilder()
                .softDelete()
                .from(PlainItem)
                .where({ id: 1 })
                .getQuery(),
        ).to.throw(MissingDeleteDateColumnError)

        expect(() =>
            dataSource
                .createQueryBuilder()
                .restore()
                .from(PlainItem)
                .where({ id: 1 })
                .getQuery(),
        ).to.throw(MissingDeleteDateColumnError)
    })
})
