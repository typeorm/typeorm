import { expect } from "chai"
import sinon from "sinon"
import { DataSource } from "../../../src/data-source/DataSource"

// Regression for https://github.com/typeorm/typeorm/issues/12242
describe("SQL Server computed columns", () => {
    afterEach(() => sinon.restore())

    it("should only mark a column as computed in its own table", async () => {
        const dataSource = new DataSource({
            type: "mssql",
            host: "localhost",
            database: "testdb",
        })
        const queryRunner = dataSource.createQueryRunner()
        try {
            const queries: string[] = []

            const columnRow = (
                tableName: string,
                isPersisted: boolean | null,
                definition: string | null,
            ) => ({
                TABLE_CATALOG: "testdb",
                TABLE_SCHEMA: "dbo",
                TABLE_NAME: tableName,
                COLUMN_NAME: "fullName",
                DATA_TYPE: "varchar",
                CHARACTER_MAXIMUM_LENGTH: null,
                COLUMN_DEFAULT: null,
                IS_NULLABLE: "YES",
                COLLATION_NAME: null,
                is_persisted: isPersisted,
                definition,
            })

            sinon.stub(queryRunner, "query").callsFake((query: string) => {
                queries.push(query)
                if (query.includes("SCHEMA_NAME()")) {
                    return Promise.resolve([{ schema_name: "dbo" }])
                }
                if (query.includes("DB_NAME()")) {
                    return Promise.resolve([{ db_name: "testdb" }])
                }
                if (query.includes(`"INFORMATION_SCHEMA"."TABLES"`)) {
                    return Promise.resolve([
                        {
                            TABLE_CATALOG: "testdb",
                            TABLE_SCHEMA: "dbo",
                            TABLE_NAME: "table_with_regular",
                        },
                        {
                            TABLE_CATALOG: "testdb",
                            TABLE_SCHEMA: "dbo",
                            TABLE_NAME: "table_with_computed",
                        },
                    ])
                }
                if (query.includes(`"sys"."computed_columns"`)) {
                    return Promise.resolve([
                        columnRow("table_with_regular", null, null),
                        columnRow(
                            "table_with_computed",
                            true,
                            `("firstName" + ' ' + "lastName")`,
                        ),
                    ])
                }
                if (query.includes(`"sys"."databases"`)) {
                    return Promise.resolve([
                        {
                            NAME: "testdb",
                            COLLATION_NAME: "SQL_Latin1_General_CP1_CI_AS",
                        },
                    ])
                }
                if (query.includes("typeorm_metadata")) {
                    return Promise.resolve([
                        { value: `"firstName" + ' ' + "lastName"` },
                    ])
                }
                return Promise.resolve([])
            })

            const tables = await queryRunner.getTables([
                "table_with_regular",
                "table_with_computed",
            ])

            const columnsQuery = queries.find((query) =>
                query.includes(`"sys"."computed_columns"`),
            )!
            // The computed column must be matched through the schema, table and
            // column it belongs to, not by column name alone: another table may
            // have a regular column with the same name.
            expect(columnsQuery).to.include(
                `LEFT JOIN "testdb"."sys"."schemas" "ss" ` +
                    `ON "ss"."name" = "columns"."TABLE_SCHEMA"`,
            )
            expect(columnsQuery).to.include(
                `LEFT JOIN "testdb"."sys"."tables" "st" ` +
                    `ON "st"."name" = "columns"."TABLE_NAME" ` +
                    `AND "st"."schema_id" = "ss"."schema_id"`,
            )
            expect(columnsQuery).to.include(
                `LEFT JOIN "testdb"."sys"."columns" "sc" ` +
                    `ON "sc"."object_id" = "st"."object_id" ` +
                    `AND "sc"."name" = "columns"."COLUMN_NAME"`,
            )
            expect(columnsQuery).to.include(
                `LEFT JOIN "testdb"."sys"."computed_columns" "cc" ` +
                    `ON "cc"."object_id" = "sc"."object_id" ` +
                    `AND "cc"."column_id" = "sc"."column_id"`,
            )

            const regularColumn = tables
                .find((table) => table.name === "table_with_regular")!
                .findColumnByName("fullName")!
            expect(regularColumn.generatedType).to.be.undefined
            expect(regularColumn.asExpression).to.be.undefined

            const computedColumn = tables
                .find((table) => table.name === "table_with_computed")!
                .findColumnByName("fullName")!
            expect(computedColumn.generatedType).to.equal("STORED")
            expect(computedColumn.asExpression).to.equal(
                `"firstName" + ' ' + "lastName"`,
            )
        } finally {
            await queryRunner.release()
        }
    })
})
