import {
    Column,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryColumn,
} from "../../../../../../src"
import { Person } from "./Person"

@Entity()
export class Language {
    @PrimaryColumn()
    personId: number

    @PrimaryColumn()
    code: string

    @Column()
    score: number

    @ManyToOne(() => Person, (person) => person.languages)
    @JoinColumn({ name: "personId" })
    person: Person
}
