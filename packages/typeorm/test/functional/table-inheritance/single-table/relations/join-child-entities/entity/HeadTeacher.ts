import { ChildEntity } from "../../../../../../../src"
import { Teacher } from "./Teacher"

@ChildEntity("Teachers' head:name?\\n")
export class HeadTeacher extends Teacher {}
