import { Column, Entity, PrimaryGeneratedColumn } from "../../../../../../src"
import { Editorial } from "./Editorial"

@Entity()
export class NestedPost {
    @PrimaryGeneratedColumn()
    id: number

    @Column(() => Editorial)
    editorial: Editorial
}
