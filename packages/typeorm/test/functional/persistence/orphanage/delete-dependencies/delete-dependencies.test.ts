import "reflect-metadata"
import { expect } from "chai"
import type { DataSource } from "../../../../../src"
import {
    closeTestingConnections,
    createTestingConnections,
    reloadTestingDatabases,
} from "../../../../utils/test-utils"
import { Child, Note, Parent, Reply, Tag } from "./entity/Entities"

describe("persistence > orphanage > delete-dependencies", () => {
    let dataSources: DataSource[] = []

    before(async () => {
        dataSources = await createTestingConnections({
            entities: [Parent, Child, Reply, Note, Tag],
            disabledDrivers: ["spanner"],
        })
    })
    beforeEach(() => reloadTestingDatabases(dataSources))
    after(() => closeTestingConnections(dataSources))

    it("should delete orphaned rows in FK dependency order when one orphan references another", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const parentRepo = dataSource.getRepository(Parent)
                const childRepo = dataSource.getRepository(Child)
                const replyRepo = dataSource.getRepository(Reply)

                const parent = new Parent()
                parent.name = "parent"
                const child = new Child()
                child.name = "child"
                parent.children = [child]
                await parentRepo.save(parent)

                const reply = new Reply()
                reply.body = "reply"
                reply.parent = parent
                reply.child = child
                await replyRepo.save(reply)

                const loaded = await parentRepo.findOneOrFail({
                    where: { id: parent.id },
                    relations: { children: true, replies: true },
                })
                loaded.children = []
                loaded.replies = []

                await parentRepo.save(loaded)

                expect(await replyRepo.count()).to.equal(0)
                expect(await childRepo.count()).to.equal(0)
            }),
        ))

    it("should remove owning many-to-many junction rows before deleting an orphaned row", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const parentRepo = dataSource.getRepository(Parent)
                const childRepo = dataSource.getRepository(Child)
                const tagRepo = dataSource.getRepository(Tag)

                const tag = await tagRepo.save(
                    tagRepo.create({ label: "urgent" }),
                )

                const parent = new Parent()
                parent.name = "parent"
                const child = new Child()
                child.name = "child"
                child.tags = [tag]
                parent.children = [child]
                await parentRepo.save(parent)

                const loaded = await parentRepo.findOneOrFail({
                    where: { id: parent.id },
                    relations: { children: true },
                })
                loaded.children = []

                await parentRepo.save(loaded)

                expect(await childRepo.count()).to.equal(0)
                expect(await tagRepo.count()).to.equal(1)

                const remainingJunctionRows = await dataSource
                    .createQueryBuilder()
                    .from("orphan_dep_child_tags", "j")
                    .getCount()
                expect(remainingJunctionRows).to.equal(0)
            }),
        ))

    it("should remove inverse many-to-many junction rows when non-nullable nullify falls back to delete", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const parentRepo = dataSource.getRepository(Parent)
                const noteRepo = dataSource.getRepository(Note)
                const tagRepo = dataSource.getRepository(Tag)

                const parent = new Parent()
                parent.name = "parent"
                const note = new Note()
                note.text = "note"
                parent.notes = [note]
                await parentRepo.save(parent)

                const tag = new Tag()
                tag.label = "important"
                tag.notes = [note]
                await tagRepo.save(tag)

                const loaded = await parentRepo.findOneOrFail({
                    where: { id: parent.id },
                    relations: { notes: true },
                })
                loaded.notes = []

                await parentRepo.save(loaded)

                expect(await noteRepo.count()).to.equal(0)
                expect(await tagRepo.count()).to.equal(1)

                const remainingJunctionRows = await dataSource
                    .createQueryBuilder()
                    .from("orphan_dep_tag_notes", "j")
                    .getCount()
                expect(remainingJunctionRows).to.equal(0)
            }),
        ))

    it("should remove junction rows and dependent orphans together in valid order", () =>
        Promise.all(
            dataSources.map(async (dataSource) => {
                const parentRepo = dataSource.getRepository(Parent)
                const childRepo = dataSource.getRepository(Child)
                const replyRepo = dataSource.getRepository(Reply)
                const tagRepo = dataSource.getRepository(Tag)

                const tag = await tagRepo.save(
                    tagRepo.create({ label: "featured" }),
                )

                const parent = new Parent()
                parent.name = "parent"
                const child = new Child()
                child.name = "child"
                child.tags = [tag]
                parent.children = [child]
                await parentRepo.save(parent)

                const reply = new Reply()
                reply.body = "reply"
                reply.parent = parent
                reply.child = child
                await replyRepo.save(reply)

                const loaded = await parentRepo.findOneOrFail({
                    where: { id: parent.id },
                    relations: { children: true, replies: true },
                })
                loaded.children = []
                loaded.replies = []

                await parentRepo.save(loaded)

                expect(await replyRepo.count()).to.equal(0)
                expect(await childRepo.count()).to.equal(0)
                expect(await tagRepo.count()).to.equal(1)
            }),
        ))
})
