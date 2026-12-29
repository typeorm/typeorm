import { Column, Entity, PrimaryColumn } from "../../../../../src"
import { prefixTransformer } from "./prefixTransformer"

@Entity()
export class Author {
    @PrimaryColumn({
        type: "varchar",
        length: 50,
        transformer: prefixTransformer,
    })
    id: string

    @Column()
    name: string
}
