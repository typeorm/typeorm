import {
    Column,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryColumn,
} from "../../../../../../src"
import { Person } from "./Person"

@Entity()
export class Friendship {
    @PrimaryColumn()
    personId: number

    @PrimaryColumn()
    friendId: number

    @Column()
    description: string

    @ManyToOne(() => Person, (person) => person.friendships)
    @JoinColumn({ name: "personId" })
    person: Person

    @ManyToOne(() => Person, (person) => person.friendOf)
    @JoinColumn({ name: "friendId" })
    friend: Person
}
