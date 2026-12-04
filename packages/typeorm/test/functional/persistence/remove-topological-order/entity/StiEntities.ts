import {
    ChildEntity,
    Column,
    Entity,
    ManyToOne,
    PrimaryGeneratedColumn,
    TableInheritance,
} from "../../../../../src"

@Entity("rto_sti_extra")
export class StiExtra {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    label: string
}

@Entity("rto_sti_parent")
@TableInheritance({ column: { type: "varchar", name: "type" } })
export class StiParent {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string
}

@ChildEntity()
export class StiChild extends StiParent {
    @ManyToOne(() => StiExtra, { nullable: true })
    extra: StiExtra | null
}

@Entity("rto_sti_ref")
export class StiReferencer {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    note: string

    @ManyToOne(() => StiParent, { nullable: true })
    parent: StiParent | null
}
