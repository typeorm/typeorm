import {
    Column,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryColumn,
} from "../../../../../src"
import { NumberItem } from "./NumberItem"

@Entity()
export class LinkItem {
    @PrimaryColumn()
    itemId: number

    @ManyToOne(() => NumberItem)
    @JoinColumn({ name: "itemId" })
    item: NumberItem

    @PrimaryColumn()
    position: number

    @Column({ type: String, nullable: true })
    name: string | null
}
