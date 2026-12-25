import { PrimaryColumn } from "../../../../../src/decorator/columns/PrimaryColumn"
import { Entity } from "../../../../../src/decorator/entity/Entity"
import { ManyToOne } from "../../../../../src/decorator/relations/ManyToOne"
import { numericTransformer } from "../numeric-transformer"
import { Task } from "./Task"

@Entity()
export class Subtask {
    @PrimaryColumn("bigint", {
        generated: "increment",
        transformer: numericTransformer,
    })
    id: number

    @ManyToOne(() => Task, (task) => task.subtasks)
    task: Task
}
