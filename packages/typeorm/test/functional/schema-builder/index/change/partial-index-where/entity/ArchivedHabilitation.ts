import { Column, Entity, Index, PrimaryColumn } from "../../../../../../../src"

@Entity({ database: "partial-index-where.attach.db" })
@Index("habilitation_open", ["subject"])
export class ArchivedHabilitation {
    @PrimaryColumn()
    id: number

    @Column()
    subject: string
}
