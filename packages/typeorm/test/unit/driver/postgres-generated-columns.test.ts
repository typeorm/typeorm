import { expect } from "chai"
import { DataSource, EntitySchema } from "../../../src"

class MetadataDataSource extends DataSource {
    async validateMetadata() {
        await this.buildMetadatas()
    }
}

describe("postgres > generated column validation", () => {
    for (const type of ["postgres", "aurora-postgres"] as const) {
        for (const version of ["17.0", "18.0"]) {
            for (const generatedType of [
                "STORED",
                "VIRTUAL",
                undefined,
            ] as const) {
                it(`validates ${generatedType ?? "default"} columns on ${type} ${version}`, async () => {
                    const dataSource = new MetadataDataSource({
                        type,
                        region: "us-east-1",
                        resourceArn: "resource",
                        secretArn: "secret",
                        database: "test",
                        driver:
                            type === "aurora-postgres"
                                ? { pg: class {} }
                                : undefined,
                        entities: [
                            new EntitySchema({
                                name: "Example",
                                columns: {
                                    id: { type: Number, primary: true },
                                    computed: {
                                        type: Number,
                                        asExpression: '"id" * 2',
                                        generatedType,
                                    },
                                },
                            }),
                        ],
                    })
                    dataSource.driver.version = version
                    if (version === "17.0" && generatedType !== "STORED") {
                        await expect(
                            dataSource.validateMetadata(),
                        ).to.be.rejectedWith(
                            "VIRTUAL generated columns require PostgreSQL 18 or later",
                        )
                    } else {
                        await dataSource.validateMetadata()
                    }
                })
            }
        }
    }
})

describe("aurora-postgres > server version", () => {
    it("loads the version through the Data API before metadata validation", async () => {
        const queries: string[] = []
        const dataSource = new MetadataDataSource({
            type: "aurora-postgres",
            region: "us-east-1",
            resourceArn: "resource",
            secretArn: "secret",
            database: "test",
            driver: {
                pg: class {
                    async query(sql: string) {
                        queries.push(sql)
                        return [{ version: "PostgreSQL 18.1 on Aurora" }]
                    }
                },
            },
        })
        await dataSource.driver.connect()
        expect(dataSource.driver.version).to.equal("18.1")
        expect(queries).to.deep.equal(["SELECT version()"])
    })
})
