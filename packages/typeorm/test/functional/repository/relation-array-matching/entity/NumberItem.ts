import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class NumberItem {
    @PrimaryColumn()
    id: number

    @Column()
    name: string

    @Column({ nullable: true })
    extra?: string

    @ManyToOne(() => Parent, (parent) => parent.numberItems)
    parent: Parent
}
