import { Entity } from "../../../../../src/decorator/entity/Entity"
import { PrimaryGeneratedColumn } from "../../../../../src/decorator/columns/PrimaryGeneratedColumn"
import { Column } from "../../../../../src/decorator/columns/Column"
import { CreateDateColumn } from "../../../../../src/decorator/columns/CreateDateColumn"
import { OneToMany } from "../../../../../src/decorator/relations/OneToMany"
import { Comment } from "./Comment"

@Entity({
    orderBy: {
        myOrder: "DESC",
    },
})
export class Post {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    myOrder: number

    @Column()
    num1: number = 1

    @Column()
    num2: number = 1

    @Column({ nullable: true })
    title: string

    @CreateDateColumn({ name: "created_at" })
    createdAt: Date

    @OneToMany(() => Comment, (comment) => comment.post)
    comments: Comment[]
}
