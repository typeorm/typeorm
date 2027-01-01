import { expect } from "chai"
import type { DataSource, EntityMetadata } from "../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { CountryEntitySchema } from "./entity/Address"
import { CompanyEntitySchema } from "./entity/Company"
import { OrderEntitySchema } from "./entity/Order"

describe("entity-schema > embedded - reused schema", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [
                CountryEntitySchema,
                CompanyEntitySchema,
                OrderEntitySchema,
            ],
        })
    })

    beforeEach(() => reloadTestingDatabases(dataSources))

    after(() => closeTestingConnections(dataSources))

    it("should register the embedded schema once per usage", () =>
        dataSources.forEach((dataSource) => {
            // cockroachdb also creates an index for every foreign key
            const streetIndices = (metadata: EntityMetadata) =>
                metadata.indices.filter(
                    (index) => index.columns[0].propertyName === "street",
                )

            const company = dataSource.getMetadata("company")
            expect(streetIndices(company)).to.have.length(1)
            expect(company.uniques).to.have.length(1)
            expect(company.foreignKeys).to.have.length(1)
            expect(company.foreignKeys[0].columnNames).to.have.length(1)

            const order = dataSource.getMetadata("order")
            expect(streetIndices(order)).to.have.length(2)
            expect(order.uniques).to.have.length(2)
            expect(order.foreignKeys).to.have.length(2)
        }))
})
