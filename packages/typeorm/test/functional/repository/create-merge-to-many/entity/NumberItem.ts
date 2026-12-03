import { Column, Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class NumberItem {
    @PrimaryColumn()
    id: number

    @Column({ type: String, nullable: true })
    name: string | null
}
