import {
    BeforeRecover,
    BeforeSoftRemove,
    Column,
    DeleteDateColumn,
    Entity,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
    VersionColumn,
} from "../../../../../src"
import { Comment } from "./Comment"
import { User } from "./User"

@Entity()
export class Post {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @Column()
    status: string

    @Column({ type: "simple-json" })
    history: string[]

    @Column({ update: false })
    slug: string

    @Column({ type: String, nullable: true })
    reason: string | null

    @ManyToOne(() => User, { nullable: true })
    deletedBy: User | null

    @OneToMany(() => Comment, (comment) => comment.post, {
        cascade: true,
    })
    comments: Comment[]

    @DeleteDateColumn()
    deletedAt: Date | null

    @UpdateDateColumn()
    updatedAt: Date

    @VersionColumn()
    version: number

    currentUser?: User

    @BeforeSoftRemove()
    beforeSoftRemove() {
        if (!this.currentUser) return
        this.status = "soft-removed"
        this.history.push("soft-removed")
        this.slug = "ignored"
        this.deletedBy = this.currentUser
    }

    @BeforeRecover()
    beforeRecover() {
        if (!this.currentUser) return
        this.status = "recovered"
        this.history.push("recovered")
        this.deletedBy = null
    }
}
