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

    it("does not inspect insertable subjects for unset, null, or ID relations", () => {
        for (const related of [undefined, null, 1]) {
            const subject = {
                entity: { related },
                metadata,
                changeMaps: [],
                get mustBeInserted(): boolean {
                    throw new Error("unexpected insertable-subject scan")
                },
            } as unknown as Subject

            new SubjectChangedColumnsComputer().compute([subject])

            if (related === undefined) expect(subject.changeMaps).to.be.empty
            else expect(subject.changeMaps[0].value).to.equal(related)
        }
    })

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
