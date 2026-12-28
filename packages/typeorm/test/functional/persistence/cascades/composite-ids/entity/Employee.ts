import { ChildEntity } from "../../../../../../src"
import { Person } from "./Person"

@ChildEntity()
export class Employee extends Person {}
