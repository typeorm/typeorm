import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    ManyToOne,
} from "../../../../../src"
import { Invoice } from "./Invoice"

@Entity()
export class InvoiceLine {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    product: string

    @ManyToOne(() => Invoice, (invoice) => invoice.lines)
    invoice: Invoice
}
