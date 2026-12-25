import { Column } from "../../../../../src/decorator/columns/Column"
import { PrimaryColumn } from "../../../../../src/decorator/columns/PrimaryColumn"
import { Entity } from "../../../../../src/decorator/entity/Entity"
import { JoinTable } from "../../../../../src/decorator/relations/JoinTable"
import { ManyToMany } from "../../../../../src/decorator/relations/ManyToMany"
import { OneToMany } from "../../../../../src/decorator/relations/OneToMany"
import { numericTransformer } from "../numeric-transformer"
import { Assignee } from "./Assignee"
import { Subtask } from "./Subtask"

@Entity()
export class Task {
    @PrimaryColumn("bigint", {
        generated: "increment",
        transformer: numericTransformer,
    })
    id: number

    @Column()
    name: string

    @ManyToMany(() => Assignee, (assignee) => assignee.tasks)
    @JoinTable()
    assignees: Assignee[]

    @OneToMany(() => Subtask, (subtask) => subtask.task)
    subtasks: Subtask[]
}
