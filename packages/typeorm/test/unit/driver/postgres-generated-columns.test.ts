import { expect } from "chai"
import { DataSource, EntitySchema } from "../../../src"

class MetadataDataSource extends DataSource {
    async validateMetadata() {
        await this.buildMetadatas()
    }
}

describe("postgres > generated column validation", () => {
    for (const version of ["17.0", "18.0"]) {
        for (const generatedType of ["STORED", "VIRTUAL", undefined] as const) {
            it(`validates ${generatedType ?? "default"} columns on PostgreSQL ${version}`, async () => {
                const dataSource = new MetadataDataSource({
                    type: "postgres",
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
})
