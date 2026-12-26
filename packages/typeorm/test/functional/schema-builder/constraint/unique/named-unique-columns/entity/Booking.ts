import {
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryColumn,
} from "../../../../../../../src"
import { Desk } from "./Desk"

@Entity()
export class Booking {
    @PrimaryColumn()
    id: number

    @ManyToOne(() => Desk)
    @JoinColumn([
        { name: "desk_room", referencedColumnName: "room" },
        { name: "desk_place", referencedColumnName: "place" },
    ])
    desk: Desk
}
