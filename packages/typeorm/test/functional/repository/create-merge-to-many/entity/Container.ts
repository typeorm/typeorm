import {
    Entity,
    JoinTable,
    ManyToMany,
    PrimaryGeneratedColumn,
} from "../../../../../src"
import { BigintItem } from "./BigintItem"
import { BinaryItem } from "./BinaryItem"
import { CompositeItem } from "./CompositeItem"
import { LinkItem } from "./LinkItem"
import { NumberItem } from "./NumberItem"
import { StringItem } from "./StringItem"

@Entity()
export class Container {
    @PrimaryGeneratedColumn()
    id: number

    @ManyToMany(() => NumberItem)
    @JoinTable()
    numberItems: NumberItem[]

    @ManyToMany(() => StringItem)
    @JoinTable()
    stringItems: StringItem[]

    @ManyToMany(() => BigintItem)
    @JoinTable()
    bigintItems: BigintItem[]

    @ManyToMany(() => BinaryItem)
    @JoinTable()
    binaryItems: BinaryItem[]

    @ManyToMany(() => CompositeItem)
    @JoinTable()
    compositeItems: CompositeItem[]

    @ManyToMany(() => LinkItem)
    @JoinTable()
    linkItems: LinkItem[]
}
