import { EntitySchema } from "../../../../../../src"
import type { Address } from "./Address"
import { AddressEntitySchema } from "./Address"

export interface Company {
    id: number
    address: Address
}

export const CompanyEntitySchema = new EntitySchema<Company>({
    name: "company",
    columns: {
        id: { type: Number, primary: true },
    },
    embeddeds: {
        address: { schema: AddressEntitySchema, prefix: "address_" },
    },
})
