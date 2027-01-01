import { Column } from "../../../../../../src"
import { Author } from "./Author"

export class Editorial {
    @Column(() => Author)
    author: Author
}
