import { Column } from "../../../../../../src/decorator/columns/Column"
import { ChildEntity } from "../../../../../../src/decorator/entity/ChildEntity"
import { IndexedChannel } from "./IndexedChannel"

@ChildEntity("mail")
export class IndexedMailChannel extends IndexedChannel {
    @Column()
    host: string
}
