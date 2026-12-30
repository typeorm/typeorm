import { Entity } from "../../../../../src/decorator/entity/Entity"
import { PrimaryGeneratedColumn } from "../../../../../src/decorator/columns/PrimaryGeneratedColumn"
import { ManyToOne } from "../../../../../src/decorator/relations/ManyToOne"
import { JoinColumn } from "../../../../../src/decorator/relations/JoinColumn"
import { DeleteDateColumn } from "../../../../../src"
import { Author } from "./Author"

@Entity()
export class Book {
    @PrimaryGeneratedColumn()
    id: number

    // No orphanedRowAction: defaults to "nullify", but the foreign key
    // is non-nullable so it cannot be set to null.
    @ManyToOne(() => Author, (author) => author.books, {
        nullable: false,
    })
    @JoinColumn()
    author: Author

    @DeleteDateColumn()
    deletedAt?: Date
}
