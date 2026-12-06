import { Column, Entity, ManyToMany, PrimaryColumn } from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class CompositeTag {
    @PrimaryColumn()
    namespace: string

    @PrimaryColumn()
    slug: string

    @Column()
    label: string

    @ManyToMany(() => Parent, (parent) => parent.compositeTags)
    parents: Parent[]
}
