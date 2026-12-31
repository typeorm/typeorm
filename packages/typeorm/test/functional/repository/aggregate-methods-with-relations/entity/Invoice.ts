import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    OneToMany,
} from "../../../../../src"
import { InvoiceLine } from "./InvoiceLine"

@Entity()
export class Invoice {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    total: number

    @OneToMany(() => InvoiceLine, (line) => line.invoice, {
        cascade: true,
        eager: true,
    })
    lines: InvoiceLine[]
}
