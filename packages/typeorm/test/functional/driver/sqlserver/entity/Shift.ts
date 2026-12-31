import { Column, Entity, PrimaryGeneratedColumn } from "../../../../../src"

@Entity()
export class Shift {
    @PrimaryGeneratedColumn()
    id: number

    @Column({ type: "time" })
    startsAt: string | Date
}
