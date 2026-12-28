import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Post } from "./Post"

@Entity()
export class Comment {
    @PrimaryColumn("uuid")
    id: string

    @Column()
    text: string

    @ManyToOne(() => Post, (post) => post.comments, {
        orphanedRowAction: "delete",
    })
    post: Post
}
