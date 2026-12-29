import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../src/data-source/DataSource"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Assignee } from "./entity/Assignee"
import { Subtask } from "./entity/Subtask"
import { Task } from "./entity/Task"

// https://github.com/typeorm/typeorm/issues/8163
describe("columns > value-transformer > generated bigint id", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Assignee, Subtask, Task],
            enabledDrivers: [
                "cockroachdb",
                "mariadb",
                "mssql",
                "mysql",
                "postgres",
            ],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    async function createTask(dataSource: DataSource) {
        const assignees = await dataSource.manager.save(Assignee, [
            { name: "Alice" },
            { name: "Bob" },
        ])
        const task = await dataSource.manager.save(Task, {
            name: "Task",
            assignees,
        })
        const subtasks = await dataSource.manager.save(Subtask, [
            { task },
            { task },
        ])
        return { task, assignees, subtasks }
    }

    it("should remove only the detached many-to-many relation", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { task, assignees } = await createTask(dataSource)
                const [alice, bob] = assignees
                const findTask = () =>
                    dataSource.manager.findOneOrFail(Task, {
                        where: { id: task.id },
                        relations: { assignees: true },
                    })

                const loadedTask = await findTask()
                loadedTask.assignees = loadedTask.assignees.filter(
                    ({ id }) => id !== alice.id,
                )
                await dataSource.manager.save(loadedTask)

                const savedTask = await findTask()
                expect(savedTask.assignees).to.deep.equal([
                    { id: bob.id, name: "Bob" },
                ])
            }),
        ))

    it("should keep relations when only another column has changed", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { task } = await createTask(dataSource)
                const findTask = () =>
                    dataSource.manager.findOneOrFail(Task, {
                        where: { id: task.id },
                        relations: { assignees: true, subtasks: true },
                    })

                const loadedTask = await findTask()
                loadedTask.name = "Renamed"
                await dataSource.manager.save(loadedTask)

                const savedTask = await findTask()
                expect(savedTask.name).to.equal("Renamed")
                expect(savedTask.assignees).to.have.length(2)
                expect(savedTask.subtasks).to.have.length(2)
            }),
        ))

    it("should apply the transformer to loaded relation ids", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const { task, assignees, subtasks } =
                    await createTask(dataSource)

                const loadedTask = await dataSource.manager.findOneOrFail(
                    Task,
                    { where: { id: task.id }, loadRelationIds: true },
                )

                expect(loadedTask.assignees).to.have.members(
                    assignees.map(({ id }) => id),
                )
                expect(loadedTask.subtasks).to.have.members(
                    subtasks.map(({ id }) => id),
                )
            }),
        ))
})
