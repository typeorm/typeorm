import {
    Column,
    Entity,
    JoinTable,
    ManyToMany,
    ManyToOne,
    OneToMany,
    PrimaryColumn,
    VersionColumn,
} from "../../../../../src"
import { Author } from "./Author"
import { Category } from "./Category"
import { Comment } from "./Comment"

@Entity()
export class Post {
    @PrimaryColumn("uuid")
    id: string

    @Column()
    title: string

    @VersionColumn()
    version: number

    @ManyToOne(() => Author)
    author: Author

    @ManyToMany(() => Category)
    @JoinTable()
    categories: Category[]

    @OneToMany(() => Comment, (comment) => comment.post, { cascade: true })
    comments: Comment[]
}
