import {
    Entity,
    JoinColumn,
    JoinTable,
    ManyToMany,
    ManyToOne,
    OneToMany,
    PrimaryColumn,
} from "../../../../../../src"
import { Course } from "./Course"
import { Page } from "./Page"
import { Tag } from "./Tag"

@Entity()
export class Chapter {
    @PrimaryColumn()
    courseId: number

    @PrimaryColumn()
    position: number

    @ManyToOne(() => Course, (course) => course.chapters)
    @JoinColumn({ name: "courseId" })
    course: Course

    @OneToMany(() => Page, (page) => page.chapter, { cascade: true })
    pages: Page[]

    @ManyToMany(() => Tag)
    @JoinTable()
    tags: Tag[]
}
