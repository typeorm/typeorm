import { ChildEntity } from "../../../../../../../src"
import { Employee } from "./Employee"

@ChildEntity()
export class Teacher extends Employee {}
