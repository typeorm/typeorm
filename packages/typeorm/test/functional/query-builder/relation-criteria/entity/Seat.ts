import { Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class Seat {
    @PrimaryColumn()
    row: number

    @PrimaryColumn()
    place: number
}
