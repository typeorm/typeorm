import { Entity } from "../../../../../../src/decorator/entity/Entity"
import { PrimaryColumn } from "../../../../../../src/decorator/columns/PrimaryColumn"
import { DeleteDateColumn } from "../../../../../../src/decorator/columns/DeleteDateColumn"

@Entity()
export class Tag {
    @PrimaryColumn()
    scope: string

    @PrimaryColumn()
    name: string

    @DeleteDateColumn()
    deletedAt: Date | null
}
