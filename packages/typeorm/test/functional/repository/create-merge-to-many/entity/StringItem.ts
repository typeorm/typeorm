import { Column, Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class StringItem {
    @PrimaryColumn()
    id: string

    @Column({ type: String, nullable: true })
    name: string | null
}
