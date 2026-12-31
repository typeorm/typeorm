import { Entity, PrimaryColumn } from "../../../../../../src"

@Entity()
export class Tag {
    @PrimaryColumn()
    id: number
}
