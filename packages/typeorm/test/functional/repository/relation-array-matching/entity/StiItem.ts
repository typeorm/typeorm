import {
    ChildEntity,
    Column,
    Entity,
    ManyToOne,
    PrimaryColumn,
    TableInheritance,
} from "../../../../../src"
import { Parent } from "./Parent"

@Entity()
@TableInheritance({ column: { type: "varchar", name: "type" } })
export class StiBaseItem {
    @PrimaryColumn()
    id: number

    @Column()
    commonName: string

    @ManyToOne(() => Parent, (parent) => parent.stiItems)
    parent: Parent
}

@ChildEntity("alpha")
export class StiAlphaItem extends StiBaseItem {
    @Column()
    alphaProp: string
}

@ChildEntity("beta")
export class StiBetaItem extends StiBaseItem {
    @Column()
    betaProp: string
}
