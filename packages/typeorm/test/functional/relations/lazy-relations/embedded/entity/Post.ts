import { Column, Entity, PrimaryGeneratedColumn } from "../../../../../../src"
import { Author } from "./Author"

@Entity()
export class Post {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @Column(() => Author)
    author: Author
}
