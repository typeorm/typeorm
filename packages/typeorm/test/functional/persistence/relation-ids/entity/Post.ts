import {
    Column,
    Entity,
    JoinTable,
    ManyToMany,
    OneToMany,
    PrimaryColumn,
} from "../../../../../src"
import { Attachment } from "./Attachment"
import { Category } from "./Category"
import { Comment } from "./Comment"
import { Tag } from "./Tag"

@Entity()
export class Post {
    @PrimaryColumn()
    id: number

    @Column()
    title: string

    @ManyToMany(() => Category, (category) => category.posts, {
        cascade: true,
    })
    @JoinTable()
    categories: Category[] | number[]

    @ManyToMany(() => Tag)
    @JoinTable({ inverseJoinColumn: { referencedColumnName: "code" } })
    tags: Tag[] | string[]

    @OneToMany(() => Comment, (comment) => comment.post, { cascade: true })
    comments: Comment[] | number[]

    @OneToMany(() => Attachment, (attachment) => attachment.post, {
        cascade: true,
    })
    attachments: Attachment[] | number[]
}
