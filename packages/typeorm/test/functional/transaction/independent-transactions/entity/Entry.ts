import { Entity } from "../../../../../src/decorator/entity/Entity"
import { PrimaryColumn } from "../../../../../src/decorator/columns/PrimaryColumn"

@Entity()
export class Entry {
    @PrimaryColumn()
    label: string

    constructor(label?: string) {
        if (label !== undefined) this.label = label
    }
}
