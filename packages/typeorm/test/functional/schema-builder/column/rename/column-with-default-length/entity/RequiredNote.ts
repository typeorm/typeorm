import { Column, Entity, PrimaryColumn } from "../../../../../../../src"

@Entity()
export class RequiredNote {
    @PrimaryColumn()
    id: number

    @Column()
    title: string
}
