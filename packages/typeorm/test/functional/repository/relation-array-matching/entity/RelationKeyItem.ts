import {
    Column,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryColumn,
    PrimaryGeneratedColumn,
} from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
export class Owner {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string
}

@Entity()
export class RelationKeyItem {
    @ManyToOne(() => Owner)
    @JoinColumn()
    owner: Owner

    @PrimaryColumn()
    ownerId: number

    @Column()
    name: string

    @ManyToOne(() => Parent, (parent) => parent.relationKeyItems)
    parent: Parent
}

@Entity()
export class CompositeRelationKeyItem {
    @PrimaryColumn()
    ownerId: number

    @PrimaryColumn()
    slot: string

    @ManyToOne(() => Owner)
    @JoinColumn({ name: "ownerId" })
    owner: Owner

    @Column()
    name: string

    @ManyToOne(() => Parent, (parent) => parent.compositeRelationKeyItems)
    parent: Parent
}
