import { Column, Entity, PrimaryColumn } from "../../../../../src"
import { prefixTransformer } from "./prefixTransformer"

@Entity()
export class Tag {
    @PrimaryColumn({
        type: "varchar",
        length: 50,
        transformer: prefixTransformer,
    })
    id: string

    @Column()
    name: string
}
