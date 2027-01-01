import { Column, JoinColumn, OneToOne } from "../../../../../../src"
import { Profile } from "./Profile"

export class Author {
    @Column()
    name: string

    @OneToOne(() => Profile)
    @JoinColumn()
    profile: Promise<Profile | null>
}
