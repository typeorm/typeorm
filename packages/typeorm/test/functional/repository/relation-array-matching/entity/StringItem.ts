import { Column, Entity, PrimaryColumn, ManyToOne } from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class StringItem {
    @PrimaryColumn()
    id: string

    @Column()
    name: string

    @Column({ nullable: true })
    extra?: string

    @ManyToOne(() => Parent, (parent) => parent.stringItems)
    parent: Parent
}
