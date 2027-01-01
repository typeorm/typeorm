/* eslint @typescript-eslint/no-unsafe-class-instance-assignment: "error" */
import { expect } from "chai"
import { EntitySchema, EntitySchemaOptions } from "../../../src"

interface User {
    id: number
}

describe("github issues > #13133 EntitySchema options", () => {
    it("accepts an object literal", () => {
        const schema = new EntitySchema<User>({
            name: "User",
            columns: { id: { type: "int", primary: true } },
        })

        expect(schema.options.name).to.equal("User")
    })

    it("accepts a constructed options object", () => {
        const options = new EntitySchemaOptions<User>()
        options.name = "User"
        options.columns = { id: { type: "int", primary: true } }

        expect(new EntitySchema(options).options).to.equal(options)
    })
})
