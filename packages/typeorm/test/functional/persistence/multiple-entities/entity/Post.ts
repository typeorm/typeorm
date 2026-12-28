import {
    Column,
    DeleteDateColumn,
    Entity,
    PrimaryColumn,
} from "../../../../../src"

@Entity()
export class Post {
    @PrimaryColumn()
    id: number

    @Column()
    title: string

    @DeleteDateColumn()
    deletedAt: Date | null
}
