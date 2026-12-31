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

    @ManyToMany(() => Group)
    @JoinTable({
        name: "user_owned_groups",
        synchronize: false,
        joinColumns: [
            { name: "groupId", referencedColumnName: "tenantId" },
            { name: "user_id", referencedColumnName: "id" },
        ],
        inverseJoinColumns: [
            { name: "groupId", referencedColumnName: "tenantId" },
            { referencedColumnName: "id" },
        ],
    })
    ownedGroups: Group[]

    @ManyToMany(() => Group)
    @JoinTable({
        name: "user_muted_groups",
        synchronize: false,
        joinColumns: [
            { name: "userId", referencedColumnName: "tenantId" },
            { referencedColumnName: "id" },
        ],
        inverseJoinColumns: [
            { name: "userId", referencedColumnName: "tenantId" },
            { name: "group_id", referencedColumnName: "id" },
        ],
    })
    mutedGroups: Group[]

    @ManyToMany(() => User)
    @JoinTable({
        name: "user_blocked_users",
        synchronize: false,
        joinColumns: [
            { name: "userId_2", referencedColumnName: "tenantId" },
            { referencedColumnName: "id" },
        ],
        inverseJoinColumns: [
            { name: "userId_2", referencedColumnName: "tenantId" },
            { referencedColumnName: "id" },
        ],
    })
    blockedUsers: User[]
}
