import {
    BeforeRecover,
    BeforeSoftRemove,
    Column,
    DeleteDateColumn,
    Entity,
    ManyToOne,
    PrimaryGeneratedColumn,
} from "../../../../../src"
import { Post } from "./Post"

@Entity()
export class Comment {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    status: string

    @ManyToOne(() => Post, (post) => post.comments)
    post: Post

    @DeleteDateColumn()
    deletedAt: Date | null

    @BeforeSoftRemove()
    beforeSoftRemove() {
        this.status = "soft-removed"
    }

    @BeforeRecover()
    beforeRecover() {
        this.status = "recovered"
    }
}
