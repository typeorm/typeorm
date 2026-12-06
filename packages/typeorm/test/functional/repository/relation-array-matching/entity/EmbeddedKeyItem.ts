import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Parent } from "./Parent"

export class EmbeddedKey {
    @PrimaryColumn()
    partA: number

    @PrimaryColumn()
    partB: string
}

@Entity()
export class EmbeddedKeyItem {
    @Column(() => EmbeddedKey)
    key: EmbeddedKey

    @Column()
    label: string

    @Column({ nullable: true })
    extra?: string

    @ManyToOne(() => Parent, (parent) => parent.embeddedKeyItems)
    parent: Parent
}
