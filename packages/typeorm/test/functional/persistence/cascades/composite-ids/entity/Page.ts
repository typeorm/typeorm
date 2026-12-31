import {
    Column,
    Entity,
    JoinColumn,
    ManyToOne,
    PrimaryColumn,
    TableInheritance,
} from "../../../../../../src"
import { Chapter } from "./Chapter"

@Entity()
@TableInheritance({ column: { type: String, name: "type" } })
export class Page {
    @PrimaryColumn()
    courseId: number

    @PrimaryColumn()
    chapterPosition: number

    @PrimaryColumn()
    position: number

    @Column()
    title: string

    @ManyToOne(() => Chapter, (chapter) => chapter.pages)
    @JoinColumn([
        { name: "courseId", referencedColumnName: "courseId" },
        { name: "chapterPosition", referencedColumnName: "position" },
    ])
    chapter: Chapter
}
