import { Column, Entity, PrimaryColumn } from "../../../../../../../src"

@Entity()
export class DefaultedNote {
    @PrimaryColumn()
    id: number

    @Column({ type: String, nullable: true, default: "fresh" })
    title: string | null
}
