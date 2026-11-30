import type { Subject } from "./Subject"
import type { EntityMetadata } from "../metadata/EntityMetadata"
import { TypeORMError } from "../error"

/**
 * Orders insert or remove subjects in proper order (using topological sorting)
 * to make sure insert or remove operations are executed in a proper order.
 */
export class SubjectTopologicalSorter {
    // -------------------------------------------------------------------------
    // Public Properties
    // -------------------------------------------------------------------------

    /**
     * Insert subjects needs to be sorted.
     */
    subjects: Subject[]

    /**
     * Unique list of entity metadatas of this subject.
     */
    metadatas: EntityMetadata[]

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    constructor(subjects: Subject[]) {
        this.subjects = [...subjects] // copy subjects to prevent changing of sent array
        this.metadatas = this.getUniqueMetadatas(this.subjects)
    }

    // -------------------------------------------------------------------------
    // Public Methods
    // -------------------------------------------------------------------------

    /**
     * Sorts (orders) subjects in their topological order.
     *
     * @param direction
     */
    sort(direction: "insert" | "delete"): Subject[] {
        // if there are no metadatas it probably mean there is no subjects... we don't have to do anything here
        if (!this.metadatas.length) return this.subjects

        const sortedSubjects: Subject[] = []

        // first if we sort for deletion all junction subjects
        if (direction === "delete") {
            const junctionSubjects = this.subjects.filter(
                (subject) => subject.metadata.isJunction,
            )
            sortedSubjects.push(...junctionSubjects)
            this.removeAlreadySorted(junctionSubjects)
        }

        // next we always insert entities with non-nullable relations, sort them first
        if (direction === "insert") {
            const nonNullableDependencies = this.getNonNullableDependencies()
            const sortedNonNullableEntityTargets = this.toposort(
                nonNullableDependencies,
            ).reverse()

            // so we have a sorted entity targets
            // go thought each of them and find all subjects with sorted entity target
            // add those sorted targets and remove them from original array of targets
            sortedNonNullableEntityTargets.forEach((sortedEntityTarget) => {
                const entityTargetSubjects = this.subjects.filter(
                    (subject) =>
                        subject.metadata.targetName === sortedEntityTarget,
                )
                sortedSubjects.push(...entityTargetSubjects)
                this.removeAlreadySorted(entityTargetSubjects)
            })
        }

        // next sort all other entities
        // same process as in above but with other entities
        const otherDependencies: string[][] = this.getDependencies()
        let sortedOtherEntityTargets = this.toposort(otherDependencies)
        if (direction === "insert")
            sortedOtherEntityTargets = sortedOtherEntityTargets.reverse()

        sortedOtherEntityTargets.forEach((sortedEntityTarget) => {
            const entityTargetSubjects = this.subjects.filter(
                (subject) => subject.metadata.targetName === sortedEntityTarget,
            )
            sortedSubjects.push(...entityTargetSubjects)
            this.removeAlreadySorted(entityTargetSubjects)
        })

        // if we have something left in the subjects add them as well
        sortedSubjects.push(...this.subjects)
        return sortedSubjects
    }

    // -------------------------------------------------------------------------
    // Protected Methods
    // -------------------------------------------------------------------------

    /**
     * Removes already sorted subjects from this.subjects list of subjects.
     *
     * @param subjects
     */
    protected removeAlreadySorted(subjects: Subject[]) {
        subjects.forEach((subject) => {
            this.subjects.splice(this.subjects.indexOf(subject), 1)
        })
    }

    /**
     * Extracts all unique metadatas from the given subjects.
     *
     * @param subjects
     */
    protected getUniqueMetadatas(subjects: Subject[]) {
        const metadatas: EntityMetadata[] = []
        subjects.forEach((subject) => {
            if (metadatas.indexOf(subject.metadata) === -1)
                metadatas.push(subject.metadata)
        })
        return metadatas
    }

    /**
     * Gets dependency tree for all entity metadatas with non-nullable relations.
     * We need to execute insertions first for entities which non-nullable relations.
     */
    protected getNonNullableDependencies(): string[][] {
        return this.collectDependencies(true)
    }

    /**
     * Gets dependency tree for all entity metadatas.
     */
    protected getDependencies(): string[][] {
        return this.collectDependencies(false)
    }

    /**
     * Collects dependency edges between entity targets, including edges to
     * present single-table inheritance child entities when a relation targets
     * their parent entity.
     *
     * @param nonNullableOnly Whether to include only non-nullable relations.
     * @returns Directed dependency edges `[dependentTargetName, referencedTargetName]`.
     */
    protected collectDependencies(nonNullableOnly: boolean): string[][] {
        const dependencies: string[][] = []
        const singleTableChildCandidates: [string, string][] = []

        this.metadatas.forEach((metadata) => {
            metadata.relationsWithJoinColumns.forEach((relation) => {
                if (nonNullableOnly && relation.isNullable) return
                // if relation is self-referenced we skip it
                if (
                    !nonNullableOnly &&
                    relation.inverseEntityMetadata === metadata
                )
                    return

                const inverseMetadata = relation.inverseEntityMetadata
                dependencies.push([
                    metadata.targetName,
                    inverseMetadata.targetName,
                ])

                // A relation targeting an STI parent (or intermediate child) can
                // reference rows of any of its STI child entities stored in the
                // same table. Record edges to present STI child metadatas directly
                // rather than matching subjects via inheritanceTree, because an STI
                // parent's inheritanceTree also contains its child classes.
                if (
                    inverseMetadata !== metadata &&
                    inverseMetadata.childEntityMetadatas?.length &&
                    inverseMetadata.childEntityMetadatas.indexOf(metadata) ===
                        -1
                ) {
                    inverseMetadata.childEntityMetadatas.forEach(
                        (childMetadata) => {
                            if (childMetadata.tableType !== "entity-child")
                                return
                            if (this.metadatas.indexOf(childMetadata) === -1)
                                return

                            singleTableChildCandidates.push([
                                metadata.targetName,
                                childMetadata.targetName,
                            ])
                        },
                    )
                }
            })
        })

        // Add STI child edges only when they do not introduce a cycle
        // (e.g. when a different STI sibling references the source entity).
        singleTableChildCandidates.forEach(([from, to]) => {
            if (
                !dependencies.some(
                    (edge) => edge[0] === from && edge[1] === to,
                ) &&
                !this.hasPath(dependencies, to, from)
            ) {
                dependencies.push([from, to])
            }
        })

        return dependencies
    }

    /**
     * Checks whether a directed path exists from `from` to `to` in `edges`.
     *
     * @param edges Directed dependency edges.
     * @param from Start node name.
     * @param to Target node name.
     * @returns True if `to` is reachable from `from`.
     */
    protected hasPath(edges: string[][], from: string, to: string): boolean {
        if (from === to) return true
        const visited = new Set<string>([from])
        const stack: string[] = [from]
        while (stack.length > 0) {
            const current = stack.pop()!
            for (const edge of edges) {
                if (edge[0] !== current) continue
                const next = edge[1]
                if (next === to) return true
                if (!visited.has(next)) {
                    visited.add(next)
                    stack.push(next)
                }
            }
        }
        return false
    }

    /**
     * Sorts given graph using topological sorting algorithm.
     *
     * Algorithm is kindly taken from https://github.com/marcelklehr/toposort repository.
     *
     * @param edges
     */
    protected toposort(edges: any[][]) {
        /**
         *
         * @param arr
         */
        function uniqueNodes(arr: any[]) {
            const res = []
            for (let i = 0, len = arr.length; i < len; i++) {
                const edge: any = arr[i]
                if (res.indexOf(edge[0]) < 0) res.push(edge[0])
                if (res.indexOf(edge[1]) < 0) res.push(edge[1])
            }
            return res
        }

        const nodes = uniqueNodes(edges)
        let cursor = nodes.length,
            i = cursor
        const sorted = new Array(cursor),
            visited = new Set<number>()

        while (i--) {
            if (!visited.has(i)) visit(nodes[i], i, [])
        }

        /**
         *
         * @param node
         * @param i
         * @param predecessors
         */
        function visit(node: any, i: number, predecessors: any[]) {
            if (predecessors.indexOf(node) >= 0) {
                throw new TypeORMError(
                    "Cyclic dependency: " + JSON.stringify(node),
                ) // todo: better error
            }

            if (!~nodes.indexOf(node)) {
                throw new TypeORMError(
                    "Found unknown node. Make sure to provided all involved nodes. Unknown node: " +
                        JSON.stringify(node),
                )
            }

            if (visited.has(i)) return
            visited.add(i)

            // outgoing edges
            const outgoing = edges.filter(function (edge) {
                return edge[0] === node
            })
            if ((i = outgoing.length)) {
                const preds = predecessors.concat(node)
                do {
                    const child = outgoing[--i][1]
                    visit(child, nodes.indexOf(child), preds)
                } while (i)
            }

            sorted[--cursor] = node
        }

        return sorted
    }
}
