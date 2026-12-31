import { Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Post } from "./Post"

@Entity()
export class Comment {
    @PrimaryColumn()
    id: number

    @ManyToOne(() => Post, (post) => post.comments)
    post: Post | null
}
