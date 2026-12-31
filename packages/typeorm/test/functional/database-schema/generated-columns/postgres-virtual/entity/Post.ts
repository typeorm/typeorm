import { Column, Entity, PrimaryGeneratedColumn } from "../../../../../../src"

@Entity()
export class Post {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    value: number

    @Column({ asExpression: `"value" * 2`, generatedType: "VIRTUAL" })
    doubled: number

    @Column({ asExpression: `"value" + 1` })
    incremented: number
}
