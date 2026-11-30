import { EntitySchema } from "../../../../../src"
import { nextTimestamp } from "./Post"

export type Tag = {
    id: number
    name: string
    createdAt: string
    updatedAt: string
}

export const TagSchema = new EntitySchema<Tag>({
    name: "tag",
    columns: {
        id: { type: Number, primary: true },
        name: { type: String },
        createdAt: {
            type: "varchar",
            length: 28,
            createDate: true,
            value: nextTimestamp,
        },
        updatedAt: {
            type: "varchar",
            length: 28,
            updateDate: true,
            value: nextTimestamp,
        },
    },
})
