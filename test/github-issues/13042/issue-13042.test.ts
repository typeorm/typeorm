import "reflect-metadata"
import { expect } from "chai"
import { EntitySchema } from "../../../src"
import type { DataSource } from "../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
} from "../../utils/test-utils"

const Note = new EntitySchema({
    name: "note",
    columns: {
        id: { type: Number, primary: true },
        status: { type: String, length: 50, default: "won't fix" },
    },
})

describe("github issues > #13042 string defaults with single quotes", () => {
    let dataSources: DataSource[]

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Note],
            enabledDrivers: ["better-sqlite3"],
            schemaCreate: true,
            dropSchema: true,
        })
    })

    after(() => closeTestingConnections(dataSources))

    it("creates and reads a column default containing a single quote", async () => {
        const note = await dataSources[0].getRepository(Note).save({})
        expect(note.status).to.equal("won't fix")
    })
})
