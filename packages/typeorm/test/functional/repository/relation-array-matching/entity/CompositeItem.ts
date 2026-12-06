import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class CompositeItem {
    @PrimaryColumn()
    tenantId: number

    @PrimaryColumn()
    code: string

    @Column()
    name: string

    @Column({ nullable: true })
    extra?: string

    @ManyToOne(() => Parent, (parent) => parent.compositeItems)
    parent: Parent
}
