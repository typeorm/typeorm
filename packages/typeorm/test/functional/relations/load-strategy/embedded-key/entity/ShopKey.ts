import { PrimaryColumn } from "../../../../../../src"

export class ShopKey {
    @PrimaryColumn()
    region: number

    @PrimaryColumn()
    number: number
}
