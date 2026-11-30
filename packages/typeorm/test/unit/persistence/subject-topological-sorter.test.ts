import "reflect-metadata"
import { expect } from "chai"
import { Subject } from "../../../src/persistence/Subject"
import { SubjectTopologicalSorter } from "../../../src/persistence/SubjectTopologicalSorter"
import type { EntityMetadata } from "../../../src/metadata/EntityMetadata"

function createMockMetadata(options: {
    targetName: string
    isJunction?: boolean
    tableType?: EntityMetadata["tableType"]
    inheritanceTree?: EntityMetadata["inheritanceTree"]
    childEntityMetadatas?: EntityMetadata[]
    relationsWithJoinColumns?: {
        isNullable: boolean
        inverseEntityMetadata: EntityMetadata
    }[]
}): EntityMetadata {
    return {
        targetName: options.targetName,
        isJunction: options.isJunction ?? false,
        tableType: options.tableType ?? "regular",
        inheritanceTree: options.inheritanceTree ?? [],
        childEntityMetadatas: options.childEntityMetadatas ?? [],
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

    it("should not pull an STI parent ahead of a referencing entity when deleting with nullable FKs", () => {
        class StiParent {}
        class StiChild extends StiParent {}

        const extraMetadata = createMockMetadata({ targetName: "Extra" })
        const parentMetadata = createMockMetadata({
            targetName: "StiParent",
            // Mirrors EntityMetadataBuilder: STI parent inheritanceTree includes child targets
            inheritanceTree: [StiParent, StiChild],
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: extraMetadata,
                },
            ],
        })
        const childMetadata = createMockMetadata({
            targetName: "StiChild",
            tableType: "entity-child",
            inheritanceTree: [StiChild, StiParent],
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: extraMetadata,
                },
            ],
        })
        parentMetadata.childEntityMetadatas = [childMetadata]

        const referencerMetadata = createMockMetadata({
            targetName: "Referencer",
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: parentMetadata,
                },
            ],
        })

        const parentSubject = new Subject({
            metadata: parentMetadata,
            identifier: { id: 1 },
            mustBeRemoved: true,
        })
        const childSubject = new Subject({
            metadata: childMetadata,
            identifier: { id: 2 },
            mustBeRemoved: true,
        })
        const referencerSubject = new Subject({
            metadata: referencerMetadata,
            identifier: { id: 3 },
            mustBeRemoved: true,
        })

        const sorted = new SubjectTopologicalSorter([
            parentSubject,
            childSubject,
            referencerSubject,
        ]).sort("delete")

        expect(sorted.indexOf(referencerSubject)).to.be.lessThan(
            sorted.indexOf(parentSubject),
        )
        expect(sorted.indexOf(referencerSubject)).to.be.lessThan(
            sorted.indexOf(childSubject),
        )
    })

    it("should delete referencing entities before STI children that have outgoing FKs", () => {
        class StiParent {}
        class StiChild extends StiParent {}

        const extraMetadata = createMockMetadata({ targetName: "Extra" })
        const parentMetadata = createMockMetadata({
            targetName: "StiParent",
            inheritanceTree: [StiParent, StiChild],
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: extraMetadata,
                },
            ],
        })
        const childMetadata = createMockMetadata({
            targetName: "StiChild",
            tableType: "entity-child",
            inheritanceTree: [StiChild, StiParent],
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: extraMetadata,
                },
            ],
        })
        parentMetadata.childEntityMetadatas = [childMetadata]

        const referencerMetadata = createMockMetadata({
            targetName: "Referencer",
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: parentMetadata,
                },
            ],
        })

        const childSubject = new Subject({
            metadata: childMetadata,
            identifier: { id: 1 },
            mustBeRemoved: true,
        })
        const referencerSubject = new Subject({
            metadata: referencerMetadata,
            identifier: { id: 2 },
            mustBeRemoved: true,
        })
        const extraSubject = new Subject({
            metadata: extraMetadata,
            identifier: { id: 3 },
            mustBeRemoved: true,
        })

        const sorted = new SubjectTopologicalSorter([
            childSubject,
            referencerSubject,
            extraSubject,
        ]).sort("delete")

        expect(sorted).to.deep.equal([
            referencerSubject,
            childSubject,
            extraSubject,
        ])
    })

    it("should not introduce a false cycle when one STI child references an entity that references the STI parent", () => {
        class StiParent {}
        class StiChildA extends StiParent {}
        class StiChildB extends StiParent {}

        const parentMetadata = createMockMetadata({
            targetName: "StiParent",
            inheritanceTree: [StiParent, StiChildA, StiChildB],
        })
        const orderMetadata = createMockMetadata({
            targetName: "Order",
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: parentMetadata,
                },
            ],
        })
        const childAMetadata = createMockMetadata({
            targetName: "StiChildA",
            tableType: "entity-child",
            inheritanceTree: [StiChildA, StiParent],
        })
        const childBMetadata = createMockMetadata({
            targetName: "StiChildB",
            tableType: "entity-child",
            inheritanceTree: [StiChildB, StiParent],
            relationsWithJoinColumns: [
                {
                    isNullable: true,
                    inverseEntityMetadata: orderMetadata,
                },
            ],
        })
        parentMetadata.childEntityMetadatas = [childAMetadata, childBMetadata]

        const childASubject = new Subject({
            metadata: childAMetadata,
            identifier: { id: 1 },
            mustBeRemoved: true,
        })
        const childBSubject = new Subject({
            metadata: childBMetadata,
            identifier: { id: 2 },
            mustBeRemoved: true,
        })
        const orderSubject = new Subject({
            metadata: orderMetadata,
            identifier: { id: 3 },
            mustBeRemoved: true,
        })

        const sorted = new SubjectTopologicalSorter([
            childASubject,
            childBSubject,
            orderSubject,
        ]).sort("delete")

        expect(sorted).to.deep.equal([
            childBSubject,
            orderSubject,
            childASubject,
        ])
    })

    it("should insert STI children after their non-nullable dependencies and before entities referencing their parent", () => {
        class StiParent {}
        class StiChild extends StiParent {}

        const extraMetadata = createMockMetadata({ targetName: "Extra" })
        const parentMetadata = createMockMetadata({
            targetName: "StiParent",
            inheritanceTree: [StiParent, StiChild],
            relationsWithJoinColumns: [
                {
                    isNullable: false,
                    inverseEntityMetadata: extraMetadata,
                },
            ],
        })
        const childMetadata = createMockMetadata({
            targetName: "StiChild",
            tableType: "entity-child",
            inheritanceTree: [StiChild, StiParent],
            relationsWithJoinColumns: [
                {
                    isNullable: false,
                    inverseEntityMetadata: extraMetadata,
                },
            ],
        })
        parentMetadata.childEntityMetadatas = [childMetadata]

        const referencerMetadata = createMockMetadata({
            targetName: "Referencer",
            relationsWithJoinColumns: [
                {
                    isNullable: false,
                    inverseEntityMetadata: parentMetadata,
                },
            ],
        })

        const referencerSubject = new Subject({
            metadata: referencerMetadata,
            canBeInserted: true,
        })
        const childSubject = new Subject({
            metadata: childMetadata,
            canBeInserted: true,
        })
        const extraSubject = new Subject({
            metadata: extraMetadata,
            canBeInserted: true,
        })

        const sorted = new SubjectTopologicalSorter([
            referencerSubject,
            childSubject,
            extraSubject,
        ]).sort("insert")

        expect(sorted).to.deep.equal([
            extraSubject,
            childSubject,
            referencerSubject,
        ])
    })
})
