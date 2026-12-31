import { Entity } from "../../../../../src/decorator/entity/Entity"
import { PrimaryColumn } from "../../../../../src/decorator/columns/PrimaryColumn"
import { Column } from "../../../../../src/decorator/columns/Column"
import { ManyToOne } from "../../../../../src/decorator/relations/ManyToOne"
import { JoinColumn } from "../../../../../src/decorator/relations/JoinColumn"
import { Post } from "./Post"

@Entity()
export class Comment {
    @PrimaryColumn()
    id: number

    @Column()
    postId: number

    @ManyToOne(() => Post)
    @JoinColumn({ name: "postId" })
    post: Post
}
