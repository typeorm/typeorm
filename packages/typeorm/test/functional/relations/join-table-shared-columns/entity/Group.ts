import { Entity, ManyToMany, PrimaryColumn } from "../../../../../src"
import { User } from "./User"

@Entity()
export class Group {
    @PrimaryColumn()
    tenantId: number

    @PrimaryColumn()
    id: number

    @ManyToMany(() => User, (user) => user.groups)
    users: User[]
}
