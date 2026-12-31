import { Column } from "../../../../../src/decorator/columns/Column"
import { DeleteDateColumn } from "../../../../../src/decorator/columns/DeleteDateColumn"
import { PrimaryColumn } from "../../../../../src/decorator/columns/PrimaryColumn"
import { Entity } from "../../../../../src/decorator/entity/Entity"
import { Profile } from "./Profile"

@Entity()
export class User {
    @PrimaryColumn()
    id: number

    @Column()
    name: string

    @Column({ type: String, nullable: true })
    nickname?: string | null

    @Column({ type: String, nullable: true, select: false })
    password?: string | null

    @Column(() => Profile)
    profile: Profile

    @DeleteDateColumn()
    deletedAt?: Date | null
}
