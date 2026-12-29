import { Column, Entity, PrimaryColumn } from "../../../../../src"

@Entity()
export class BinaryItem {
    @PrimaryColumn({ type: "blob" })
    id: Uint8Array

    @Column({ type: String, nullable: true })
    name: string | null
}
