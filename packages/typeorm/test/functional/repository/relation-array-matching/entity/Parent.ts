import {
    Column,
    Entity,
    JoinTable,
    ManyToMany,
    OneToMany,
    PrimaryGeneratedColumn,
} from "../../../../../src"
import { BufferKeyItem } from "./BufferKeyItem"
import { CompositeItem } from "./CompositeItem"
import { CompositeTag } from "./CompositeTag"
import { DateKeyItem } from "./DateKeyItem"
import { EmbeddedKeyItem } from "./EmbeddedKeyItem"
import { NumberItem } from "./NumberItem"
import { StringItem } from "./StringItem"

@Entity()
export class Parent {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @OneToMany(() => StringItem, (item) => item.parent)
    stringItems: StringItem[]

    @OneToMany(() => NumberItem, (item) => item.parent)
    numberItems: NumberItem[]

    @OneToMany(() => CompositeItem, (item) => item.parent)
    compositeItems: CompositeItem[]

    @OneToMany(() => EmbeddedKeyItem, (item) => item.parent)
    embeddedKeyItems: EmbeddedKeyItem[]

    @OneToMany(() => DateKeyItem, (item) => item.parent)
    dateKeyItems: DateKeyItem[]

    @OneToMany(() => BufferKeyItem, (item) => item.parent)
    bufferKeyItems: BufferKeyItem[]

    @ManyToMany(() => CompositeTag, (tag) => tag.parents)
    @JoinTable()
    compositeTags: CompositeTag[]
}
