import {
    Column,
    Entity,
    OneToMany,
    OneToOne,
    PrimaryGeneratedColumn,
} from "../../../../../../../src"
import { Employee } from "./Employee"

@Entity()
export class Department {
    @PrimaryGeneratedColumn()
    id: number

    @Column()
    name: string

    @OneToMany(() => Employee, (employee) => employee.department)
    employees: Employee[]

    @OneToOne(() => Employee, (employee) => employee.managedDepartment)
    manager: Employee | null
}
