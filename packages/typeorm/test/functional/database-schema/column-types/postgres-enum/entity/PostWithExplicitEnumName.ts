import { Column } from "../../../../../../src/decorator/columns/Column"
import { Entity } from "../../../../../../src/decorator/entity/Entity"
import { PrimaryGeneratedColumn } from "../../../../../../src"

@Entity("custom_enum_table")
export class PostWithExplicitEnumName {
    @PrimaryGeneratedColumn()
    id: number

    @Column("enum", {
        name: "custom_status",
        enum: ["A", "B", "C"],
        enumName: "custom_enum_table_custom_status_enum",
    })
    status: string
}
