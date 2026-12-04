import {
    Column,
    Entity,
    JoinTable,
    ManyToMany,
    ManyToOne,
    OneToMany,
    PrimaryGeneratedColumn,
} from "../../../../../../src"

@Entity("orphan_dep_parent")
export class Parent {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string

    @OneToMany(() => Child, (child) => child.parent, { cascade: true })
    children: Child[]

    @OneToMany(() => Reply, (reply) => reply.parent, { cascade: true })
    replies: Reply[]

    @OneToMany(() => Note, (note) => note.parent, { cascade: true })
    notes: Note[]
}

@Entity("orphan_dep_tag")
export class Tag {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    label: string

    @ManyToMany(() => Child, (child) => child.tags)
    children: Child[]

    @ManyToMany(() => Note, (note) => note.tags)
    @JoinTable({ name: "orphan_dep_tag_notes" })
    notes: Note[]
}

@Entity("orphan_dep_child")
export class Child {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string

    @ManyToOne(() => Parent, (parent) => parent.children, {
        nullable: false,
        orphanedRowAction: "delete",
    })
    parent: Parent

    @ManyToMany(() => Tag, (tag) => tag.children, { onDelete: "NO ACTION" })
    @JoinTable({ name: "orphan_dep_child_tags" })
    tags: Tag[]
}

@Entity("orphan_dep_reply")
export class Reply {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    body: string

    @ManyToOne(() => Parent, (parent) => parent.replies, {
        nullable: false,
        orphanedRowAction: "delete",
    })
    parent: Parent

    @ManyToOne(() => Child, { nullable: true })
    child: Child | null
}

@Entity("orphan_dep_note")
export class Note {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    text: string

    // Default orphanedRowAction ("nullify") with nullable: false falls back to delete
    @ManyToOne(() => Parent, (parent) => parent.notes, {
        nullable: false,
    })
    parent: Parent

    @ManyToMany(() => Tag, (tag) => tag.notes, { onDelete: "NO ACTION" })
    tags: Tag[]
}
