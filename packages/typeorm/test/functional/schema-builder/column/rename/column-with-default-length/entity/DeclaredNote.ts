import { Column, Entity, PrimaryColumn } from "../../../../../../../src"

@Entity()
export class DeclaredNote {
    @PrimaryColumn()
    id: number

    @Column({ type: String, length: 255, nullable: true })
    title: string | null
}
