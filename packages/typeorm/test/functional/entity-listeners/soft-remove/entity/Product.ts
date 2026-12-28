import {
    BeforeSoftRemove,
    Column,
    DeleteDateColumn,
    Entity,
    PrimaryColumn,
} from "../../../../../src"

@Entity()
export class Product {
    @PrimaryColumn()
    id: number

    @Column()
    price: number

    @Column({ asExpression: "price * 2", generatedType: "STORED" })
    total: number

    @DeleteDateColumn()
    deletedAt: Date | null

    @BeforeSoftRemove()
    beforeSoftRemove() {
        this.price = 5
        this.total = 100
    }
}
