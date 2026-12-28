import type {
    EntitySubscriberInterface,
    RecoverEvent,
    SoftRemoveEvent,
} from "../../../../../src"
import { EventSubscriber } from "../../../../../src"
import { Post } from "../entity/Post"

@EventSubscriber()
export class PostSubscriber implements EntitySubscriberInterface<Post> {
    listenTo() {
        return Post
    }

    async beforeSoftRemove({ entity }: SoftRemoveEvent<Post>) {
        if (entity?.currentUser) entity.reason = "spam"
    }

    async beforeRecover({ entity }: RecoverEvent<Post>) {
        if (entity?.currentUser) entity.reason = null
    }
}
