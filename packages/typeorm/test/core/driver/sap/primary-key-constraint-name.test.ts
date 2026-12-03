import { expect } from "chai"
import "reflect-metadata"
import { DataSource, Table, TableColumn } from "../../../../src"

// The SAP driver builds the primary key constraint name from the table it is
// handed. A table that has no primary key yet — the case of ADDING the first
// one — has no primary columns either, so reading the first one throws
// instead of producing SQL.
//
// No HANA instance is involved: the driver is only used to generate SQL.
describe("driver > sap > primary key constraint name", () => {
    let dataSource: DataSource

    before(() => {
        dataSource = new DataSource({
            type: "sap",
            host: "localhost",
            port: 39041,
            username: "SYSTEM",
            password: "HXEHana1",
            logging: false,
        })
    })

    function keylessTable() {
        return new Table({
            name: "post",
            columns: [
                new TableColumn({
                    name: "id",
                    type: "int",
                    isPrimary: false,
                }),
            ],
        })
    }

    it("generates the ADD CONSTRAINT statement for a table that has no primary key yet", () => {
        const table = keylessTable()
        expect(table.primaryColumns).to.have.length(0)

        const queryRunner = dataSource.createQueryRunner()
        const query = (queryRunner as any).createPrimaryKeySql(table, ["id"])

        expect(query.query).to.contain("ADD CONSTRAINT")
        expect(query.query).to.contain('PRIMARY KEY ("id")')
    })

    it("uses the constraint name it is given", () => {
        const table = keylessTable()
        const queryRunner = dataSource.createQueryRunner()
        const query = (queryRunner as any).createPrimaryKeySql(
            table,
            ["id"],
            "PK_custom",
        )

        expect(query.query).to.contain('ADD CONSTRAINT "PK_custom"')
    })
})