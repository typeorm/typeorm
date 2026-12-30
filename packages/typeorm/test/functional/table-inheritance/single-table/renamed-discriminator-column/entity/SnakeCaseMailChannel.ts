import { Column } from "../../../../../../src/decorator/columns/Column"
import { ChildEntity } from "../../../../../../src/decorator/entity/ChildEntity"
import { SnakeCaseChannel } from "./SnakeCaseChannel"

@ChildEntity("mail")
export class SnakeCaseMailChannel extends SnakeCaseChannel {
    @Column()
    host: string
}
