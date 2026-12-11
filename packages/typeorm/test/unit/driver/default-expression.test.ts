import { expect } from "chai"
import { DataSource } from "../../../src/data-source/DataSource"
import type { ColumnMetadata } from "../../../src/metadata/ColumnMetadata"
import { TableColumn } from "../../../src/schema-builder/table/TableColumn"

// Regression for https://github.com/typeorm/typeorm/issues/12247
describe("default expression comparison", () => {
    function changedColumns(
        type: "postgres" | "cockroachdb",
        tableDefault: string,
        metadataDefault: ColumnMetadata["default"],
    ): number {
        const dataSource =
            type === "postgres"
                ? new DataSource({ type, host: "localhost" })
                : new DataSource({
                      type,
                      host: "localhost",
                      timeTravelQueries: false,
                  })
        const columnMetadata = {
            databaseName: "updatedAt",
            propertyName: "updatedAt",
            type: "bigint",
            length: "",
            isArray: false,
            precision: undefined,
            scale: undefined,
            comment: undefined,
            default: metadataDefault,
            isPrimary: false,
            isNullable: false,
            enumName: undefined,
            enum: undefined,
            isGenerated: false,
            spatialFeatureType: undefined,
            srid: undefined,
            generatedType: undefined,
            asExpression: undefined,
            collation: undefined,
            entityMetadata: { uniques: [] },
        } as unknown as ColumnMetadata
        const tableColumn = new TableColumn({
            name: "updatedAt",
            type: type === "postgres" ? "bigint" : "int8",
            length: "",
            isPrimary: false,
            isNullable: false,
            isUnique: false,
            isGenerated: false,
            default: tableDefault,
        })
        return dataSource.driver.findChangedColumns(
            [tableColumn],
            [columnMetadata],
        ).length
    }

    for (const type of ["postgres", "cockroachdb"] as const) {
        describe(type, () => {
            it("treats an identical expression default as unchanged", () => {
                expect(
                    changedColumns(
                        type,
                        "extract(epoch from now()) * 1000",
                        () => "EXTRACT(EPOCH FROM now()) * 1000",
                    ),
                ).to.equal(0)
            })

            it("treats the database-normalized expression as unchanged", () => {
                expect(
                    changedColumns(
                        type,
                        "(extract(epoch from now()) * (1000)::numeric)",
                        () => "EXTRACT(EPOCH FROM now()) * 1000",
                    ),
                ).to.equal(0)
            })

            it("still reports a different expression as changed", () => {
                expect(
                    changedColumns(
                        type,
                        "(extract(epoch from now()) * (2000)::numeric)",
                        () => "EXTRACT(EPOCH FROM now()) * 1000",
                    ),
                ).to.equal(1)
            })

            it("does not strip casts inside quoted literals", () => {
                expect(
                    changedColumns(type, "'a'", () => "'a::numeric'"),
                ).to.equal(1)
                expect(
                    changedColumns(type, "'a::numeric'", () => "'a::numeric'"),
                ).to.equal(0)
            })

            it("still reports a value-changing cast as changed", () => {
                expect(
                    changedColumns(
                        type,
                        "sqrt(random())",
                        () => "sqrt(random()::int)",
                    ),
                ).to.equal(1)
                expect(
                    changedColumns(
                        type,
                        "sqrt(random()::int)",
                        () => "sqrt(random()::int)",
                    ),
                ).to.equal(0)
            })

            it("keeps parentheses inside text defaults", () => {
                expect(
                    changedColumns(type, "'1000'", () => "'(1000)'"),
                ).to.equal(1)
                expect(
                    changedColumns(type, "'(1000)'", () => "'(1000)'"),
                ).to.equal(0)
            })

            it("keeps the case of double-quoted identifiers", () => {
                expect(
                    changedColumns(type, '"myfunc"()', () => '"MyFunc"()'),
                ).to.equal(1)
                expect(
                    changedColumns(type, '"MyFunc"()', () => '"MyFunc"()'),
                ).to.equal(0)
            })

            it("ignores casts the database appends to literals", () => {
                expect(
                    changedColumns(
                        type,
                        "'foo'::character varying",
                        () => "'foo'",
                    ),
                ).to.equal(0)
                expect(
                    changedColumns(type, "(1000)::bigint", () => "1000"),
                ).to.equal(0)
            })
        })
    }
})
