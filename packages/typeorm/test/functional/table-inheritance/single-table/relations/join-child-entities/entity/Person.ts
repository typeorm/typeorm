import {
    Column,
    Entity,
    PrimaryGeneratedColumn,
    TableInheritance,
} from "../../../../../../../src"

@Entity()
@TableInheritance({ column: { type: "varchar", name: "type" } })
export class Person {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string
}
