import { Column, Entity, PrimaryGeneratedColumn } from "../../../../src"

@Entity()
export class Setting {
    @PrimaryGeneratedColumn()
    id: number

    @Column({ type: "boolean" })
    enabled: boolean
}
