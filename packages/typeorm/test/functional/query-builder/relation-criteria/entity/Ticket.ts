import { Column, Entity, ManyToOne, PrimaryColumn } from "../../../../../src"
import { Seat } from "./Seat"

@Entity()
export class Ticket {
    @PrimaryColumn()
    id: number

    @Column()
    holder: string

    @ManyToOne(() => Seat)
    seat: Seat
}
