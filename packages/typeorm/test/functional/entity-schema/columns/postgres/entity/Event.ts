import { EntitySchema } from "../../../../../../src"

export const EventSchema = new EntitySchema({
    name: "event",
    columns: {
        id: {
            type: Number,
            primary: true,
            generated: "identity",
            generatedIdentity: "ALWAYS",
        },
        day: {
            type: "date",
            utc: true,
        },
    },
})
