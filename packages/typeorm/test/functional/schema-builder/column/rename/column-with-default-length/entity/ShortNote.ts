import { Column, Entity, PrimaryColumn } from "../../../../../../../src"

@Entity()
export class ShortNote {
    @PrimaryColumn()
    id: number

    @Column({ type: String, length: 64, nullable: true })
    title: string | null
}
