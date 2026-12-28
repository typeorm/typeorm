import { Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class Category {
    @PrimaryColumn("uuid")
    id: string
}
