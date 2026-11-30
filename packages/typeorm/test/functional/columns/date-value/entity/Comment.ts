import {
    Column,
    CreateDateColumn,
    Entity,
    PrimaryColumn,
} from "../../../../../src"
import { nextTimestamp } from "./Post"

export const prefix = {
    to: (value?: string | null) => (value ? `t:${value}` : value),
    from: (value?: string | null) => (value ? value.slice(2) : value),
}

@Entity()
export class Comment {
    @PrimaryColumn()
    id: number

    @Column()
    text: string

    @CreateDateColumn({
        type: "varchar",
        length: 30,
        transformer: prefix,
        value: nextTimestamp,
    })
    createdAt: string
}
