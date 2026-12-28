import { Column, Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class Tag {
    @PrimaryColumn()
    id: number

    @Column({ unique: true })
    code: string
}
