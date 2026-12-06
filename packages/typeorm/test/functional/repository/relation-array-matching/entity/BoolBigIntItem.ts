import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class BoolBigIntItem {
    @PrimaryColumn()
    active: boolean

    @PrimaryColumn({ type: "bigint" })
    seq: bigint

    @Column()
    name: string

    @Column({ nullable: true })
    extra?: string

    @ManyToOne(() => Parent, (parent) => parent.boolBigIntItems)
    parent: Parent
}
