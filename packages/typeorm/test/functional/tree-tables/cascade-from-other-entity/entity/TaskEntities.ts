import {
    Entity,
    ManyToOne,
    OneToMany,
    PrimaryColumn,
    Tree,
    TreeChildren,
    TreeParent,
} from "../../../../../src"

@Entity()
@Tree("closure-table")
export class ClosureTask {
    @PrimaryColumn()
    id: number

    @TreeParent()
    parent: ClosureTask

    @TreeChildren()
    children: ClosureTask[]

    @ManyToOne("ClosureGroup", "tasks")
    group: unknown
}

@Entity()
export class ClosureGroup {
    @PrimaryColumn()
    id: number

    @OneToMany(() => ClosureTask, (task) => task.group, { cascade: true })
    tasks: ClosureTask[]
}

@Entity()
@Tree("materialized-path")
export class MaterializedPathTask {
    @PrimaryColumn()
    id: number

    @TreeParent()
    parent: MaterializedPathTask

    @TreeChildren()
    children: MaterializedPathTask[]

    @ManyToOne("MaterializedPathGroup", "tasks")
    group: unknown
}

@Entity()
export class MaterializedPathGroup {
    @PrimaryColumn()
    id: number

    @OneToMany(() => MaterializedPathTask, (task) => task.group, {
        cascade: true,
    })
    tasks: MaterializedPathTask[]
}

@Entity()
@Tree("nested-set")
export class NestedSetTask {
    @PrimaryColumn()
    id: number

    @TreeParent()
    parent: NestedSetTask

    @TreeChildren()
    children: NestedSetTask[]

    @ManyToOne("NestedSetGroup", "tasks")
    group: unknown
}

@Entity()
export class NestedSetGroup {
    @PrimaryColumn()
    id: number

    @OneToMany(() => NestedSetTask, (task) => task.group, { cascade: true })
    tasks: NestedSetTask[]
}
