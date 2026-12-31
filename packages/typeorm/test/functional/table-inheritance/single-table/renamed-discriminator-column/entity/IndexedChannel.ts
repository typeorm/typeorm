import { Column } from "../../../../../../src/decorator/columns/Column"
import { PrimaryGeneratedColumn } from "../../../../../../src/decorator/columns/PrimaryGeneratedColumn"
import { Entity } from "../../../../../../src/decorator/entity/Entity"
import { TableInheritance } from "../../../../../../src/decorator/entity/TableInheritance"
import { Index } from "../../../../../../src/decorator/Index"

@Entity()
@TableInheritance({ column: { name: "channel_kind", type: String } })
export class IndexedChannel {
    @PrimaryGeneratedColumn()
    id: number

    @Index()
    @Column({ name: "channel_kind" })
    kind: string
}
