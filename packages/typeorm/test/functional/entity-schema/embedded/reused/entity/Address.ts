import { EntitySchema } from "../../../../../../src"

export interface Country {
    id: number
}

export interface Address {
    street: string
    code: string
    country: Country
}

export const CountryEntitySchema = new EntitySchema<Country>({
    name: "country",
    columns: {
        id: { type: Number, primary: true },
    },
})

export const AddressEntitySchema = new EntitySchema<Address>({
    name: "address",
    columns: {
        street: { type: String },
        code: { type: String, unique: true },
    },
    relations: {
        country: {
            type: "many-to-one",
            target: "country",
            joinColumn: { name: "countryId" },
        },
    },
    indices: [{ columns: ["street"] }],
})
