import {
    ChildEntity,
    JoinColumn,
    ManyToOne,
    OneToOne,
    type Relation,
} from "../../../../../../../src"
import { Department } from "./Department"
import { Person } from "./Person"

@ChildEntity()
export class Employee extends Person {
    @ManyToOne(() => Department, (department) => department.employees)
    department: Relation<Department>

    @OneToOne(() => Department, (department) => department.manager)
    @JoinColumn()
    managedDepartment: Relation<Department>
}
