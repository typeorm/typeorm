import { expect } from "chai"
import type { DataSource } from "../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../utils/test-utils"
import { Seat } from "./entity/Seat"
import { Ticket } from "./entity/Ticket"

describe("query builder > relation criteria", () => {
    let dataSources: DataSource[]
    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Seat, Ticket],
        })
    })
    beforeEach(async () => {
        await reloadTestingDatabases(dataSources)
        await Promise.all(
            dataSources.map(async (dataSource) => {
                await dataSource.manager.insert(Seat, [
                    { row: 1, place: 0 },
                    { row: 1, place: 1 },
                ])
                await dataSource.manager.insert(Ticket, [
                    { id: 1, holder: "Ann", seat: { row: 1, place: 0 } },
                    { id: 2, holder: "Bob", seat: { row: 1, place: 1 } },
                ])
            }),
        )
    })
    after(() => closeTestingConnections(dataSources))

    // https://github.com/typeorm/typeorm/issues/13250
    describe("when a key of the related entity is 0", () => {
        it("should select by the relation", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const tickets = await dataSource
                        .getRepository(Ticket)
                        .createQueryBuilder("ticket")
                        .where({ seat: { row: 1, place: 0 } })
                        .getMany()

                    expect(tickets).to.deep.equal([{ id: 1, holder: "Ann" }])
                }),
            ))

        it("should update by the relation", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const repository = dataSource.getRepository(Ticket)
                    await repository.update(
                        { seat: { row: 1, place: 0 } },
                        { holder: "Cid" },
                    )

                    const tickets = await repository.find({
                        order: { id: "ASC" },
                    })
                    expect(tickets).to.deep.equal([
                        { id: 1, holder: "Cid" },
                        { id: 2, holder: "Bob" },
                    ])
                }),
            ))

        it("should delete by the relation", () =>
            Promise.all(
                dataSources.map(async (dataSource) => {
                    const repository = dataSource.getRepository(Ticket)
                    await repository.delete({ seat: { row: 1, place: 0 } })

                    const tickets = await repository.find()
                    expect(tickets).to.deep.equal([{ id: 2, holder: "Bob" }])
                }),
            ))
    })
})
