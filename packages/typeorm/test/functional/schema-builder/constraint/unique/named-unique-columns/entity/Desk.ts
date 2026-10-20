import {
    Column,
    Entity,
    PrimaryColumn,
    Unique,
    VirtualColumn,
} from "../../../../../../../src"

@Entity()
@Unique("desk_spot", ["room", "place"])
export class Desk {
    @PrimaryColumn()
    id: number

    @Column()
    room: string

    @Column()
    place: string

    @VirtualColumn({
        type: "int",
        query: (alias) =>
            `SELECT COUNT(*) FROM booking WHERE booking.desk_room = ${alias}.room`,
    })
    bookings: number
}
