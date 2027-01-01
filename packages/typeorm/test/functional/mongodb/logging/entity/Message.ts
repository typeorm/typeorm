import { ObjectId } from "mongodb"
import { Column, Entity, ObjectIdColumn } from "../../../../../src"

@Entity()
export class Message {
    @ObjectIdColumn()
    id: ObjectId

    @Column()
    text: string
}
