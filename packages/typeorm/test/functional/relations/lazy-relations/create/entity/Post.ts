import {
    BaseEntity,
    Column,
    Entity,
    ManyToOne,
    PrimaryColumn,
} from "../../../../../../src"
import { Category } from "./Category"

@Entity()
export class Post extends BaseEntity {
    @PrimaryColumn()
    id: number

    @Column()
    title: string

    @Column()
    categoryId: number

    @ManyToOne(() => Category, (category) => category.posts)
    category: Promise<Category>
}
