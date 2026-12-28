import {
    Column,
    Entity,
    JoinColumn,
    OneToOne,
    PrimaryColumn,
} from "../../../../../../src"
import { Person } from "./Person"

@Entity()
export class Profile {
    @PrimaryColumn()
    personId: number

    @Column()
    description: string

    @OneToOne(() => Person, (person) => person.profile)
    @JoinColumn({ name: "personId" })
    person: Person
}
