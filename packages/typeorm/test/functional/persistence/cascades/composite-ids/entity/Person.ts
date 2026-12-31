import {
    Column,
    Entity,
    OneToMany,
    OneToOne,
    PrimaryColumn,
    TableInheritance,
} from "../../../../../../src"
import { Friendship } from "./Friendship"
import { Language } from "./Language"
import { Profile } from "./Profile"

@Entity()
@TableInheritance({ column: { type: String, name: "type" } })
export class Person {
    @PrimaryColumn()
    id: number

    @Column()
    name: string

    @OneToMany(() => Language, (language) => language.person, {
        cascade: true,
    })
    languages: Language[]

    @OneToOne(() => Profile, (profile) => profile.person, { cascade: true })
    profile: Profile

    @OneToMany(() => Friendship, (friendship) => friendship.person, {
        cascade: true,
    })
    friendships: Friendship[]

    @OneToMany(() => Friendship, (friendship) => friendship.friend, {
        cascade: true,
    })
    friendOf: Friendship[]
}
