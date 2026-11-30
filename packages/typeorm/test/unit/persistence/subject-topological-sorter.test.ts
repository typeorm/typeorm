import "reflect-metadata"
import { expect } from "chai"
import { Subject } from "../../../src/persistence/Subject"
import { SubjectTopologicalSorter } from "../../../src/persistence/SubjectTopologicalSorter"
import type { EntityMetadata } from "../../../src/metadata/EntityMetadata"

function createMockMetadata(options: {
    targetName: string
    isJunction?: boolean
    relationsWithJoinColumns?: {
        isNullable: boolean
        inverseEntityMetadata: EntityMetadata
    }[]
}): EntityMetadata {
    return {
        targetName: options.targetName,
        isJunction: options.isJunction ?? false,
        inheritanceTree: [],
        relationsWithJoinColumns: options.relationsWithJoinColumns ?? [],
    } as unknown as EntityMetadata
}

describe("persistence > SubjectTopologicalSorter", () => {
    it("should sort orphaned delete subjects without entity or databaseEntity by FK dependency", () => {
        const parentMetadata = createMockMetadata({ targetName: "Parent" })
        const childMetadata = createMockMetadata({
            targetName: "Child",
            relationsWithJoinColumns: [
                {
                    isNullable: false,
                    inverseEntityMetadata: parentMetadata,
                },
            ],
        })
        const replyMetadata = createMockMetadata({
            targetName: "Reply",
            relationsWithJoinColumns: [
                {
                    isNullable: false,
                    inverseEntityMetadata: parentMetadata,
                },
                {
                    isNullable: true,
                    inverseEntityMetadata: childMetadata,
                },
            ],
        })

        // Orphan delete subjects have only an identifier (no entity, no databaseEntity)
        const childOrphan = new Subject({
            metadata: childMetadata,
            identifier: { id: 1 },
            mustBeRemoved: true,
        })
        const replyOrphan = new Subject({
            metadata: replyMetadata,
            identifier: { id: 2 },
            mustBeRemoved: true,
        })

        const sorted = new SubjectTopologicalSorter([
            childOrphan,
            replyOrphan,
        ]).sort("delete")

        expect(sorted).to.deep.equal([replyOrphan, childOrphan])
    })

    it("should place junction subjects before dependent and referenced entity subjects on delete", () => {
        const parentMetadata = createMockMetadata({ targetName: "Parent" })
        const childMetadata = createMockMetadata({
            targetName: "Child",
            relationsWithJoinColumns: [
                {
                    isNullable: false,
                    inverseEntityMetadata: parentMetadata,
                },
            ],
        })
        const replyMetadata = createMockMetadata({
            targetName: "Reply",
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: childMetadata,
                },
            ],
        })
        const junctionMetadata = createMockMetadata({
            targetName: "child_tags_tag",
            isJunction: true,
        })

        const childOrphan = new Subject({
            metadata: childMetadata,
            identifier: { id: 1 },
            mustBeRemoved: true,
        })
        const replyOrphan = new Subject({
            metadata: replyMetadata,
            identifier: { id: 2 },
            mustBeRemoved: true,
        })
        const junctionRemoval = new Subject({
            metadata: junctionMetadata,
            identifier: { childId: 1, tagId: 10 },
            mustBeRemoved: true,
        })

        const sorted = new SubjectTopologicalSorter([
            childOrphan,
            replyOrphan,
            junctionRemoval,
        ]).sort("delete")

        expect(sorted).to.deep.equal([
            junctionRemoval,
            replyOrphan,
            childOrphan,
        ])
    })
})
