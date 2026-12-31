import { Column } from "../../../../../../src"
import { Color } from "./Color"
import { Counters } from "./Counters"

export class Image {
    @Column()
    url: string

    @Column(() => Color)
    colors: Color[]
}

export class Gallery {
    @Column()
    name: string

    @Column(() => Image)
    images: Image[]

    @Column(() => Counters)
    counters: Counters
}
