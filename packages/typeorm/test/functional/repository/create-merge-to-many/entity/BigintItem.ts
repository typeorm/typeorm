import { Column, Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class BigintItem {
    @PrimaryColumn({ type: "bigint" })
    id: bigint

    @Column({ type: String, nullable: true })
    name: string | null
}
