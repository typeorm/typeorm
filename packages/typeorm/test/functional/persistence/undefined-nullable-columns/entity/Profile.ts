import { Column } from "../../../../../src/decorator/columns/Column"

export class Profile {
    @Column()
    city: string

    @Column({ type: String, nullable: true })
    phone?: string | null
}
