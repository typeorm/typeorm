import { Entity } from "../../../../../src/decorator/entity/Entity"
import { PrimaryColumn } from "../../../../../src/decorator/columns/PrimaryColumn"
import { ManyToOne } from "../../../../../src/decorator/relations/ManyToOne"
import { Author } from "./Author"

@Entity()
export class Post {
    @PrimaryColumn()
    id: number

    @ManyToOne(() => Author, { onDelete: "CASCADE" })
    author: Author
}
