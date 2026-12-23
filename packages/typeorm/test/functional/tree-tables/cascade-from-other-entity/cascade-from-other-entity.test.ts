import { expect } from "chai"
import type { DataSource } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import {
    ClosureGroup,
    ClosureTask,
    MaterializedPathGroup,
    MaterializedPathTask,
    NestedSetGroup,
    NestedSetTask,
} from "./entity/TaskEntities"

// https://github.com/typeorm/typeorm/issues/10330
describe("tree-tables > cascade from other entity", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [__dirname + "/entity/*{.js,.ts}"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    for (const [type, Task, Group] of [
        ["closure-table", ClosureTask, ClosureGroup],
        ["materialized-path", MaterializedPathTask, MaterializedPathGroup],
    ] as const) {
        it(`should insert a ${type} root without a tree parent`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const taskRepository = dataSource.getTreeRepository(Task)
                    const existingRoot = await taskRepository.save({ id: 1 })

                    // the group has the same id as the existing root
                    await dataSource
                        .getRepository(Group)
                        .save({ id: 1, tasks: [{ id: 2 }] })

                    const descendants =
                        await taskRepository.findDescendants(existingRoot)
                    expect(descendants.map((task) => task.id)).to.eql([1])
                }),
            ))
    }

    for (const [type, Task, Group] of [
        ["closure-table", ClosureTask, ClosureGroup],
        ["materialized-path", MaterializedPathTask, MaterializedPathGroup],
        ["nested-set", NestedSetTask, NestedSetGroup],
    ] as const) {
        it(`should use the ${type} parent when it is saved together with its child`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const taskRepository = dataSource.getTreeRepository(Task)
                    const child = { id: 3 }
                    const parent = { id: 2, children: [child] }

                    // the group cascades to the child before its tree parent is known
                    // and has the same id as the tree parent
                    await dataSource
                        .getRepository(Group)
                        .save({ id: 2, tasks: [parent, child] })

                    const descendants = await taskRepository.findDescendants(
                        await taskRepository.findOneByOrFail({ id: 2 }),
                    )
                    expect(descendants.map((task) => task.id)).to.have.members([
                        2, 3,
                    ])
                }),
            ))

        it(`should keep the ${type} parent when relating an existing node`, () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const taskRepository = dataSource.getTreeRepository(Task)
                    const groupRepository = dataSource.getRepository(Group)
                    const root = await taskRepository.save({ id: 1 })
                    await taskRepository.save({ id: 2, parent: root })

                    for (const tasks of [[{ id: 2 }], []]) {
                        await groupRepository.save({ id: 1, tasks })

                        const group = await groupRepository.findOneOrFail({
                            where: { id: 1 },
                            relations: { tasks: true },
                        })
                        expect(group.tasks).to.eql(tasks)

                        const descendants =
                            await taskRepository.findDescendants(root)
                        expect(
                            descendants.map((task) => task.id),
                        ).to.have.members([1, 2])
                    }
                }),
            ))
    }
})
