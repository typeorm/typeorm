import {
    Entity,
    JoinTable,
    ManyToMany,
    PrimaryColumn,
} from "../../../../../src"
import { Group } from "./Group"

@Entity()
export class User {
    @PrimaryColumn()
    tenantId: number

    @PrimaryColumn()
    id: number

    @ManyToMany(() => Group, (group) => group.users)
    @JoinTable({
        name: "user_groups",
        joinColumns: [
            { name: "tenant_id", referencedColumnName: "tenantId" },
            { name: "user_id", referencedColumnName: "id" },
        ],
        inverseJoinColumns: [
            { name: "tenant_id", referencedColumnName: "tenantId" },
            { name: "group_id", referencedColumnName: "id" },
        ],
    })
    groups: Group[]

    @ManyToMany(() => User)
    @JoinTable({
        name: "user_friends",
        synchronize: false,
        joinColumns: [
            { name: "tenantId", referencedColumnName: "tenantId" },
            { name: "id", referencedColumnName: "id" },
        ],
        inverseJoinColumns: [
            { name: "tenantId", referencedColumnName: "tenantId" },
            { name: "id", referencedColumnName: "id" },
        ],
    })
    friends: User[]

    @ManyToMany(() => User)
    @JoinTable({ name: "user_followers", synchronize: false })
    followers: User[]
}
