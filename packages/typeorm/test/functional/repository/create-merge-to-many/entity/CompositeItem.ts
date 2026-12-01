import { Column, Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class CompositeItem {
    @PrimaryColumn()
    tenantId: number

    @PrimaryColumn({ type: String })
    code: string | null

    @Column({ type: String, nullable: true })
    name: string | null
}
