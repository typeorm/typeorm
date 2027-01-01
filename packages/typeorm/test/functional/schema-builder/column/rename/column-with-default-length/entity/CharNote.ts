import { Column, Entity, PrimaryColumn } from "../../../../../../../src"

@Entity()
export class CharNote {
    @PrimaryColumn()
    id: number

    @Column({ type: "char", nullable: true })
    title: string | null
}
