import { Entity, OneToMany, PrimaryColumn } from "../../../../../../src"
import { Chapter } from "./Chapter"

@Entity()
export class Course {
    @PrimaryColumn()
    id: number

    @OneToMany(() => Chapter, (chapter) => chapter.course, { cascade: true })
    chapters: Chapter[]
}
