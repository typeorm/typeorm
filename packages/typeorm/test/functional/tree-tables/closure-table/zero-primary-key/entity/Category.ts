import {
    Column,
    Entity,
    PrimaryColumn,
    Tree,
    TreeChildren,
    TreeParent,
} from "../../../../../../src"

@Entity()
@Tree("closure-table")
export class Category {
    @PrimaryColumn()
    id: number

    @Column()
    name: string

    @TreeParent()
    parent: Category

    @TreeChildren({ cascade: true })
    children: Category[]
}
