import { Column, Entity, PrimaryColumn } from "../../../../../../../src"

@Entity()
export class DeclaredCharNote {
    @PrimaryColumn()
    id: number

    @Column({ type: "char", length: 1, nullable: true })
    title: string | null
}
