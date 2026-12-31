import { Column, Entity, OneToMany } from "../../../../../../src"
import { Item } from "./Item"
import { ShopKey } from "./ShopKey"

@Entity()
export class Shop {
    @Column(() => ShopKey)
    key: ShopKey

    @Column()
    name: string

    @OneToMany(() => Item, (item) => item.shop)
    items: Item[]
}
