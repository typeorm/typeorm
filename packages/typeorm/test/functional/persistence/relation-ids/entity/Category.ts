import { Column, Entity, ManyToMany, PrimaryColumn } from "../../../../../src"
import { Post } from "./Post"

@Entity()
export class Category {
    @PrimaryColumn()
    id: number

    @Column()
    name: string

    @ManyToMany(() => Post, (post) => post.categories)
    posts: Post[] | number[]
}
