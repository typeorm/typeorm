import { expect } from "chai"
import type { ObjectLiteral } from "../../../src/common/ObjectLiteral"
import type { EntityMetadata } from "../../../src/metadata/EntityMetadata"
import { CascadesSubjectBuilder } from "../../../src/persistence/subject-builder/CascadesSubjectBuilder"
import { Subject } from "../../../src/persistence/Subject"
import { OrmUtils } from "../../../src/util/OrmUtils"

function createMetadata(): EntityMetadata {
    const metadata = {
        target: function Item() {},
        getEntityIdMap(entity: ObjectLiteral): ObjectLiteral | undefined {
            return entity.id === undefined ? undefined : { id: entity.id }
        },
        compareEntities(
            firstEntity: ObjectLiteral,
            secondEntity: ObjectLiteral,
        ): boolean {
            const firstId = metadata.getEntityIdMap(firstEntity)
            const secondId = metadata.getEntityIdMap(secondEntity)
            return (
                !!firstId &&
                !!secondId &&
                OrmUtils.compareIds(firstId, secondId)
            )
        },
    }
    return metadata as unknown as EntityMetadata
}

function findSubject(
    builder: CascadesSubjectBuilder,
    metadata: EntityMetadata,
    entity: ObjectLiteral,
): Subject | undefined {
    return (
        builder as unknown as {
            findByPersistEntityLike(
                entityTarget: EntityMetadata["target"],
                entity: ObjectLiteral,
            ): Subject | undefined
        }
    ).findByPersistEntityLike(metadata.target, entity)
}

function createUnkeyableId(code: string): ObjectLiteral {
    const prototype = {}
    Object.defineProperty(prototype, "internal", {
        value: true,
        enumerable: false,
    })
    return Object.assign(Object.create(prototype), { code })
}

describe("CascadesSubjectBuilder", () => {
    it("finds a matching unkeyed subject from a keyed lookup in subject order", () => {
        const metadata = createMetadata()
        const unkeyed = new Subject({
            metadata,
            entity: { id: createUnkeyableId("x") },
        })
        const keyed = new Subject({
            metadata,
            entity: { id: { code: "x" } },
        })

        const unkeyedFirstBuilder = new CascadesSubjectBuilder([unkeyed, keyed])
        expect(
            findSubject(unkeyedFirstBuilder, metadata, {
                id: { code: "x" },
            }),
        ).to.equal(unkeyed)

        const keyedFirstBuilder = new CascadesSubjectBuilder([keyed, unkeyed])
        expect(
            findSubject(keyedFirstBuilder, metadata, {
                id: { code: "x" },
            }),
        ).to.equal(keyed)
    })

    it("indexes subjects with cyclic object and array ids without overflowing", () => {
        const metadata = createMetadata()
        const cyclicObject: ObjectLiteral = {}
        cyclicObject.self = cyclicObject
        const cyclicArray: unknown[] = []
        cyclicArray.push(cyclicArray)

        const objectSubject = new Subject({
            metadata,
            entity: { id: cyclicObject },
        })
        const arraySubject = new Subject({
            metadata,
            entity: { id: cyclicArray },
        })

        const builder = new CascadesSubjectBuilder([
            objectSubject,
            arraySubject,
        ])

        expect(findSubject(builder, metadata, { id: cyclicObject })).to.equal(
            objectSubject,
        )
        expect(findSubject(builder, metadata, { id: cyclicArray })).to.equal(
            arraySubject,
        )
    })

    it("finds dense and sparse array id subjects regardless of lookup direction", () => {
        const metadata = createMetadata()
        const denseArray = [1]
        const sparseArray = new Array(2)
        sparseArray[0] = 1

        expect(
            OrmUtils.compareIds({ id: denseArray }, { id: sparseArray }),
        ).to.equal(true)

        const denseSubject = new Subject({
            metadata,
            entity: { id: denseArray },
        })
        const sparseSubject = new Subject({
            metadata,
            entity: { id: sparseArray },
        })

        const denseFirstBuilder = new CascadesSubjectBuilder([
            denseSubject,
            sparseSubject,
        ])
        expect(
            findSubject(denseFirstBuilder, metadata, { id: sparseArray }),
        ).to.equal(denseSubject)
        expect(
            findSubject(denseFirstBuilder, metadata, { id: denseArray }),
        ).to.equal(denseSubject)

        const sparseFirstBuilder = new CascadesSubjectBuilder([
            sparseSubject,
            denseSubject,
        ])
        expect(
            findSubject(sparseFirstBuilder, metadata, { id: denseArray }),
        ).to.equal(sparseSubject)
        expect(
            findSubject(sparseFirstBuilder, metadata, { id: sparseArray }),
        ).to.equal(sparseSubject)
    })
})
