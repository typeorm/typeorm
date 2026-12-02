import type {
    DataSource,
    EntitySubscriberInterface,
    InsertEvent,
} from "../../../../src"
import { EventSubscriber } from "../../../../src"
import { Post } from "../entity/Post"

@EventSubscriber()
export class PostSubscriber implements EntitySubscriberInterface<Post> {
    // Per data source: the tests run every data source at once
    static receivedInstances = new Map<DataSource, boolean[]>()

    listenTo() {
        return Post
    }

    afterInsert(event: InsertEvent<Post>) {
        const received =
            PostSubscriber.receivedInstances.get(event.connection) ?? []
        received.push(event.entity instanceof Post)
        PostSubscriber.receivedInstances.set(event.connection, received)
    }
}
