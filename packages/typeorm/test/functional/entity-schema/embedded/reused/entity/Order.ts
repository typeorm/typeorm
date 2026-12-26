import { EntitySchema } from "../../../../../../src"
import type { Address } from "./Address"
import { AddressEntitySchema } from "./Address"

export interface Order {
    id: number
    billing: Address
    shipping: Address
}

export const OrderEntitySchema = new EntitySchema<Order>({
    name: "order",
    columns: {
        id: { type: Number, primary: true },
    },
    embeddeds: {
        billing: { schema: AddressEntitySchema, prefix: "billing_" },
        shipping: { schema: AddressEntitySchema, prefix: "shipping_" },
    },
})
