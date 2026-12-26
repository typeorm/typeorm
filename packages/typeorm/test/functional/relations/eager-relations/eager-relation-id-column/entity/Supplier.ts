import {
    Column,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryGeneratedColumn,
} from "../../../../../../src"
import { Category } from "./Category"

@Entity()
export class Supplier {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string

    @Column({ name: "category_id" })
    categoryId: number

    @ManyToOne(() => Category, { eager: true })
    @JoinColumn({ name: "category_id" })
    category: Category
}
