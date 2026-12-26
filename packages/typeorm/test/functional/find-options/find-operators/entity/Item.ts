import { Column, Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class Item {
    @PrimaryColumn()
    id: number

    @Column()
    name: string
}
