import {
    Column,
    Entity,
    JoinTable,
    ManyToMany,
    ManyToOne,
    PrimaryGeneratedColumn,
    RelationId,
} from "../../../../../src"
import { Author } from "./Author"
import { Tag } from "./Tag"

@Entity()
export class Book {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @ManyToOne(() => Author)
    author: Author

    @RelationId((book: Book) => book.author)
    authorId: string

    @ManyToMany(() => Tag)
    @JoinTable()
    tags: Tag[]

    @RelationId((book: Book) => book.tags)
    tagIds: string[]
}
