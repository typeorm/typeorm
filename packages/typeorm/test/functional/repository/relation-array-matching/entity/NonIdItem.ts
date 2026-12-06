import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class NonIdItem {
    @PrimaryColumn()
    code: string

    @Column()
    name: string

    @Column({ nullable: true })
    extra?: string

    @ManyToOne(() => Parent, (parent) => parent.nonIdItems)
    parent: Parent
}
