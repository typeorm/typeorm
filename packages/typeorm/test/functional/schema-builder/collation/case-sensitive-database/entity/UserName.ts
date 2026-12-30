import { ViewColumn, ViewEntity } from "../../../../../../src/index"

@ViewEntity({ expression: `SELECT "name" FROM "user"` })
export class UserName {
    @ViewColumn()
    name: string
}
