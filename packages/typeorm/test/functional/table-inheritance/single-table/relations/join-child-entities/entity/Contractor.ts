import { ChildEntity, ManyToOne } from "../../../../../../../src"
import { Department } from "./Department"
import { Person } from "./Person"

@ChildEntity()
export class Contractor extends Person {
    @ManyToOne(() => Department)
    department: Department
}
