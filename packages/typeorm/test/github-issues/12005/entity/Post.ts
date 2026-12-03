import {
    BeforeInsert,
    Column,
    Entity,
    PrimaryGeneratedColumn,
} from "../../../../src"

@Entity()
export class Post {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    title: string

    @Column()
    slug: string

    @BeforeInsert()
    setSlug() {
        this.slug = this.title.toLowerCase().replaceAll(/\s+/g, "-")
    }
}
