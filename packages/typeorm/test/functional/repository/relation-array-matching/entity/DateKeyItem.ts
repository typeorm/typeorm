import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class DateKeyItem {
    @PrimaryColumn()
    createdAt: Date

    @PrimaryColumn()
    code: string

    @Column()
    name: string

    @ManyToOne(() => Parent, (parent) => parent.dateKeyItems)
    parent: Parent
}
