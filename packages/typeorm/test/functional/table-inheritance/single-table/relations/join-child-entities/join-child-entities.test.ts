import { expect } from "chai"
import "reflect-metadata"
import type { DataSource } from "../../../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../../utils/test-utils"
import { Contractor } from "./entity/Contractor"
import { Department } from "./entity/Department"
import { Employee } from "./entity/Employee"
import { HeadTeacher } from "./entity/HeadTeacher"
import { Teacher } from "./entity/Teacher"

describe("table-inheritance > single-table > relations > join child entities", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            disabledDrivers: ["spanner"],
            entities: [__dirname + "/entity/*{.js,.ts}"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    async function prepareData(dataSource: DataSource) {
        const department = await dataSource.manager.save(
            dataSource.manager.create(Department, { name: "Science" }),
        )

        for (const [entity, name] of [
            [Employee, "Alice"],
            [Teacher, "Bob"],
            [HeadTeacher, "Carol"],
            [Contractor, "Dave"],
        ] as const) {
            await dataSource.manager.save(
                dataSource.manager.create(entity, { name, department }),
            )
        }

        await dataSource.manager.save(
            dataSource.manager.create(HeadTeacher, {
                name: "Erin",
                managedDepartment: department,
            }),
        )
    }

    for (const relationLoadStrategy of ["join", "query"] as const) {
        it(`should load descendants of the related child entity using "${relationLoadStrategy}" strategy`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    await prepareData(dataSource)

                    const department = await dataSource.manager.findOneOrFail(
                        Department,
                        {
                            where: { name: "Science" },
                            relations: { employees: true, manager: true },
                            relationLoadStrategy,
                        },
                    )

                    const employees = department.employees.sort((a, b) =>
                        a.name.localeCompare(b.name),
                    )
                    expect(
                        employees.map((employee) => employee.name),
                    ).to.deep.equal(["Alice", "Bob", "Carol"])
                    expect(employees[0]).to.be.instanceOf(Employee)
                    expect(employees[1]).to.be.instanceOf(Teacher)
                    expect(employees[2]).to.be.instanceOf(HeadTeacher)

                    expect(department.manager).to.be.instanceOf(HeadTeacher)
                    expect(department.manager!.name).to.equal("Erin")
                }),
            ))
    }

    it("should find entities by a column of a related descendant", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await prepareData(dataSource)

                const count = (name: string) =>
                    dataSource.manager.countBy(Department, {
                        employees: { name },
                    })

                expect(await count("Bob")).to.equal(1)
                expect(await count("Dave")).to.equal(0)
            }),
        ))

    it("should join descendants in a query with parameters and pagination", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await prepareData(dataSource)

                const [departments, count] = await dataSource.manager
                    .createQueryBuilder(Department, "department")
                    .leftJoinAndSelect("department.employees", "employee")
                    .where("department.name = :name", { name: "Science" })
                    .orderBy("employee.name")
                    .take(1)
                    .getManyAndCount()

                expect(count).to.equal(1)
                expect(
                    departments[0].employees.map((employee) => employee.name),
                ).to.deep.equal(["Alice", "Bob", "Carol"])
            }),
        ))

    it("should not detach descendants when a loaded entity is saved", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                await prepareData(dataSource)

                const department = await dataSource.manager.findOneOrFail(
                    Department,
                    {
                        where: { name: "Science" },
                        relations: { employees: true },
                    },
                )
                await dataSource.manager.save(department)

                expect(
                    await dataSource.manager.countBy(Employee, {
                        department: { id: department.id },
                    }),
                ).to.equal(3)
            }),
        ))
})
