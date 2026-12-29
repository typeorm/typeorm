import { Entity } from "../../../../../../src/decorator/entity/Entity"
import { PrimaryGeneratedColumn } from "../../../../../../src/decorator/columns/PrimaryGeneratedColumn"

@Entity()
export class User {
    @PrimaryGeneratedColumn("uuid", { default: () => "uuid_generate_v1mc()" })
    id: string
}
