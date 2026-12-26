import { expect } from "chai"
import { SubjectChangedColumnsComputer } from "../../../src/persistence/SubjectChangedColumnsComputer"
import type { Subject } from "../../../src/persistence/Subject"

describe("SubjectChangedColumnsComputer", () => {
    type Entity = { related?: Entity | number | null }
    const relation = {
        persistenceEnabled: true,
        getEntityValue: (entity: Entity) => entity.related,
    }
    const metadata = { columns: [], relationsWithJoinColumns: [relation] }

    it("resolves a batch of inserted relations with one subject pass", () => {
        const entities: Entity[] = Array.from({ length: 100 }, () => ({}))
        entities.forEach((entity, index) => {
            entity.related = entities[(index + 1) % entities.length]
        })

        let insertionChecks = 0
        const subjects = entities.map(
            (entity) =>
                ({
                    entity,
                    metadata,
                    changeMaps: [],
                    get mustBeInserted() {
                        insertionChecks++
                        return true
                    },
                }) as unknown as Subject,
        )

        new SubjectChangedColumnsComputer().compute(subjects)

        expect(insertionChecks).to.equal(subjects.length)
        subjects.forEach((subject, index) => {
            expect(subject.changeMaps[0].value).to.equal(
                subjects[(index + 1) % subjects.length],
            )
        })
    })

    it("keeps the first insertable subject for a shared entity", () => {
        const related: Entity = {}
        const owner = {
            entity: { related },
            metadata,
            changeMaps: [],
            mustBeInserted: false,
        } as unknown as Subject
        const ignored = {
            entity: related,
            metadata,
            changeMaps: [],
            mustBeInserted: false,
        } as unknown as Subject
        const first = {
            entity: related,
            metadata,
            changeMaps: [],
            mustBeInserted: true,
        } as unknown as Subject
        const second = {
            entity: related,
            metadata,
            changeMaps: [],
            mustBeInserted: true,
        } as unknown as Subject

        new SubjectChangedColumnsComputer().compute([
            owner,
            ignored,
            first,
            second,
        ])

        expect(owner.changeMaps[0].value).to.equal(first)
    })
})
