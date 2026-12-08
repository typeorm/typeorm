import { Column, Entity, PrimaryColumn } from "../../../../../../../src"

@Entity()
export class NullableNote {
    @PrimaryColumn()
    id: number

    @Column({ type: String, nullable: true })
    title: string | null
}
