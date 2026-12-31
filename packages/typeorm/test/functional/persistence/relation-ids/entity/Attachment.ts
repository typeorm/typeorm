import { Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Post } from "./Post"

@Entity()
export class Attachment {
    @PrimaryColumn()
    id: number

    @ManyToOne(() => Post, (post) => post.attachments, {
        orphanedRowAction: "delete",
    })
    post: Post | null
}
