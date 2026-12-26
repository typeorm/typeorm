import { Column } from "../../../../../src/decorator/columns/Column"
import { PrimaryColumn } from "../../../../../src/decorator/columns/PrimaryColumn"
import { Entity } from "../../../../../src/decorator/entity/Entity"
import { ManyToMany } from "../../../../../src/decorator/relations/ManyToMany"
import { numericTransformer } from "../numeric-transformer"
import { Task } from "./Task"

@Entity()
export class Assignee {
    @PrimaryColumn("bigint", {
        generated: "increment",
        transformer: numericTransformer,
    })
    id: number

    @Column()
    name: string

    @ManyToMany(() => Task, (task) => task.assignees)
    tasks: Task[]
}
