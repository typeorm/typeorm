import {
    Column,
    Entity,
    JoinTable,
    ManyToMany,
    PrimaryColumn,
} from "../../../../../src"

@Entity()
export class BinaryId {
    @PrimaryColumn({ type: "blob" })
    id: Buffer

    @Column()
    name: string

    @ManyToMany(() => BinaryId, { cascade: true })
    @JoinTable({
        joinColumn: { name: "ownerId" },
        inverseJoinColumn: { name: "relatedId" },
    })
    related: BinaryId[] | Buffer[]
}
