import { Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class Author {
    @PrimaryColumn("uuid")
    id: string
}
