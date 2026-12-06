import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class BufferKeyItem {
    @PrimaryColumn({ type: "blob" })
    keyBytes: Buffer

    @PrimaryColumn()
    code: string

    @Column()
    name: string

    @ManyToOne(() => Parent, (parent) => parent.bufferKeyItems)
    parent: Parent
}
