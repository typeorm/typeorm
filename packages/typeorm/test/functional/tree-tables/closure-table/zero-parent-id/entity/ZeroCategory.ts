import { Column } from "../../../../../../src/decorator/columns/Column"
import { PrimaryColumn } from "../../../../../../src/decorator/columns/PrimaryColumn"
import { Entity } from "../../../../../../src/decorator/entity/Entity"
import { Tree } from "../../../../../../src/decorator/tree/Tree"
import { TreeChildren } from "../../../../../../src/decorator/tree/TreeChildren"
import { TreeParent } from "../../../../../../src/decorator/tree/TreeParent"

@Entity()
@Tree("closure-table")
export class ZeroCategory {
    @PrimaryColumn()
    id: number

    @Column()
    name: string

    @TreeParent()
    parent: ZeroCategory

    @TreeChildren({ cascade: true })
    children: ZeroCategory[]
}
