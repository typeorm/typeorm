import { Column, Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class Translation {
    @PrimaryColumn("uuid")
    postId: string

    @PrimaryColumn()
    language: string

    @Column()
    title: string
}
