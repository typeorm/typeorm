import { Entity } from "../../../../../src/decorator/entity/Entity"
import { PrimaryGeneratedColumn } from "../../../../../src/decorator/columns/PrimaryGeneratedColumn"
import { OneToMany } from "../../../../../src/decorator/relations/OneToMany"
import { Book } from "./Book"

@Entity()
export class Author {
    @PrimaryGeneratedColumn()
    id: number

    @OneToMany(() => Book, (book) => book.author, {
        cascade: true,
        eager: true,
    })
    books: Book[]
}
