import { Column } from "../../../../../../src/decorator/columns/Column"
import { ChildEntity } from "../../../../../../src/decorator/entity/ChildEntity"
import { Channel } from "./Channel"

@ChildEntity("mail")
export class MailChannel extends Channel {
    @Column()
    host: string
}
