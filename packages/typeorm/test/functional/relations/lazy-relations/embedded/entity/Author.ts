import { Column, JoinColumn, ManyToOne, OneToOne } from "../../../../../../src"
import { Profile } from "./Profile"

export class Author {
    @Column()
    name: string = "Default author"

    @OneToOne(() => Profile)
    @JoinColumn()
    profile: Promise<Profile | null>

    @ManyToOne(() => Profile)
    backupProfile: Promise<Profile | null>
}
