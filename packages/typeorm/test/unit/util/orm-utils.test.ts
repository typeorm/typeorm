import { expect } from "chai"
import { runInNewContext } from "node:vm"
import type { DeepPartial } from "../../../src"
import { OrmUtils } from "../../../src/util/OrmUtils"

describe(`OrmUtils`, () => {
    // Regression: https://github.com/typeorm/typeorm/issues/13123
    describe("uniq", () => {
        for (const value of [0, false, "", null, undefined]) {
            it(`deduplicates ${String(value)} using a callback`, () => {
                expect(
                    OrmUtils.uniq([value, value], (item) => item),
                ).to.deep.equal([value])
            })
        }

        it("deduplicates empty strings by property", () => {
            expect(
                OrmUtils.uniq(["", "", "a", "b", "ab"], "length"),
            ).to.deep.equal(["", "a", "ab"])
        })

        it("preserves the first object for each callback value", () => {
            const first = { id: 0 }
            const second = { id: 1 }
            const input = [first, { id: 0 }, second, { id: 1 }]

            expect(OrmUtils.uniq(input, (item) => item.id)).to.deep.equal([
                first,
                second,
            ])
            expect(input).to.have.length(4)
        })
    })

    describe("parseSqlCheckExpression", () => {
        it("parses a simple CHECK constraint", () => {
            // Spaces between CHECK values
            expect(
                OrmUtils.parseSqlCheckExpression(
                    `CREATE TABLE "foo_table" (
                        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
                        "col" varchar CHECK("col" IN ('FOO', 'BAR', 'BAZ')) NOT NULL,
                        "some_other_col" integer NOT NULL
                        );`,
                    "col",
                ),
            ).to.have.same.members(["FOO", "BAR", "BAZ"])

            // No spaces between CHECK values
            expect(
                OrmUtils.parseSqlCheckExpression(
                    `CREATE TABLE "foo_table" (
                        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
                        "col" varchar CHECK("col" IN ('FOO','BAR','BAZ')) NOT NULL,
                        "some_other_col" integer NOT NULL
                        );`,
                    "col",
                ),
            ).to.have.same.members(["FOO", "BAR", "BAZ"])
        })

        it("returns undefined when the column doesn't have a CHECK", () => {
            expect(
                OrmUtils.parseSqlCheckExpression(
                    `CREATE TABLE "foo_table" (
                        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
                        "col" varchar NOT NULL,
                        "some_other_col" integer NOT NULL
                        );`,
                    "col",
                ),
            ).to.equal(undefined)
        })

        it("parses a CHECK constraint with values containing special characters", () => {
            expect(
                OrmUtils.parseSqlCheckExpression(
                    `CREATE TABLE "foo_table" (
                        "id" integer PRIMARY KEY AUTOINCREMENT NOT NULL,
                        "col" varchar CHECK("col" IN (
                                    'a,b',
                                    ',c,',
                                    'd''d',
                                    '''e''',
                                    'f'',''f',
                                    ''')',
                                    ')'''
                                )
                            ) NOT NULL,
                        "some_other_col" integer NOT NULL
                        );`,
                    "col",
                ),
            ).to.have.same.members([
                "a,b",
                ",c,",
                "d'd",
                "'e'",
                "f','f",
                "')",
                ")'",
            ])
        })
    })

    describe("mergeDeep", () => {
        it("should handle simple values.", () => {
            expect(OrmUtils.mergeDeep(1, 2)).to.equal(1)
            expect(OrmUtils.mergeDeep(2, 1)).to.equal(2)
            expect(OrmUtils.mergeDeep(2, 1, 1)).to.equal(2)
            expect(OrmUtils.mergeDeep(1, 2, 1)).to.equal(1)
            expect(OrmUtils.mergeDeep(1, 1, 2)).to.equal(1)
            expect(OrmUtils.mergeDeep(2, 1, 2)).to.equal(2)
        })

        it("should handle ordering and indempotence.", () => {
            const a = { a: 1 }
            const b = { a: 2 }
            expect(OrmUtils.mergeDeep(a, b)).to.deep.equal(b)
            expect(OrmUtils.mergeDeep(b, a)).to.deep.equal(a)
            expect(OrmUtils.mergeDeep(b, a, a)).to.deep.equal(a)
            expect(OrmUtils.mergeDeep(a, b, a)).to.deep.equal(a)
            expect(OrmUtils.mergeDeep(a, a, b)).to.deep.equal(b)
            expect(OrmUtils.mergeDeep(b, a, b)).to.deep.equal(b)
            const c = { a: 3 }
            expect(OrmUtils.mergeDeep(a, b, c)).to.deep.equal(c)
            expect(OrmUtils.mergeDeep(b, c, b)).to.deep.equal(b)
            expect(OrmUtils.mergeDeep(c, a, a)).to.deep.equal(a)
            expect(OrmUtils.mergeDeep(c, b, a)).to.deep.equal(a)
            expect(OrmUtils.mergeDeep(a, c, b)).to.deep.equal(b)
            expect(OrmUtils.mergeDeep(b, a, c)).to.deep.equal(c)
        })

        it("should skip nested promises in sources.", () => {
            expect(
                OrmUtils.mergeDeep({}, { p: Promise.resolve() }),
            ).to.deep.equal({})
            expect(
                OrmUtils.mergeDeep({}, { p: { p: Promise.resolve() } }),
            ).to.deep.equal({ p: {} })
            const a = { p: Promise.resolve(0) }
            const b = { p: Promise.resolve(1) }
            expect(OrmUtils.mergeDeep(a, {})).to.deep.equal(a)
            expect(OrmUtils.mergeDeep(a, b)).to.deep.equal(a)
            expect(OrmUtils.mergeDeep(b, a)).to.deep.equal(b)
            expect(OrmUtils.mergeDeep(b, {})).to.deep.equal(b)
        })

        it("should merge moderately deep objects correctly.", () => {
            const c = {
                a: { b: { c: { d: { e: 123, f: 99, h: { i: 23 } } }, f: 31 } },
                g: 19,
            }
            const a: DeepPartial<typeof c> = {
                a: { b: { c: { d: { e: 123, h: { i: 23 } } } } },
                g: 19,
            }
            const b: DeepPartial<typeof c> = {
                a: { b: { c: { d: { f: 99 } }, f: 31 } },
            }

            expect(OrmUtils.mergeDeep(a, b)).to.deep.equal(c)
            expect(OrmUtils.mergeDeep(b, a)).to.deep.equal(c)
            expect(OrmUtils.mergeDeep(b, a, a)).to.deep.equal(c)
            expect(OrmUtils.mergeDeep(a, b, a)).to.deep.equal(c)
            expect(OrmUtils.mergeDeep(a, a, b)).to.deep.equal(c)
            expect(OrmUtils.mergeDeep(b, a, b)).to.deep.equal(c)
        })

        it("should merge recursively deep objects correctly", () => {
            const a: Record<string, unknown> = {}
            const b: Record<string, unknown> = {}

            a["b"] = b
            a["a"] = a
            b["a"] = a

            expect(OrmUtils.mergeDeep({}, a))
        })

        it("should reference copy complex instances of classes.", () => {
            class Foo {
                recursive: Foo

                constructor() {
                    this.recursive = this
                }
            }

            const foo = new Foo()
            const result = OrmUtils.mergeDeep({}, { foo })
            expect(result).to.have.property("foo")
            expect(result.foo).to.equal(foo)
        })
    })

    describe("cloneObject", () => {
        it("should create a shallow copy of an instance without invoking the constructor", () => {
            class SomeClass {
                static hasConstructorBeenInvoked = false

                constructor(
                    public someString: string,
                    public someNumber: number,
                ) {
                    if (SomeClass.hasConstructorBeenInvoked) {
                        throw Error(
                            "The constructor was invoked a second time!",
                        )
                    }
                    SomeClass.hasConstructorBeenInvoked = true
                }

                clone() {
                    return new SomeClass(this.someString, this.someNumber)
                }
            }

            const obj = new SomeClass("string", 0)

            let objCopy: SomeClass | undefined
            let objCopy2: SomeClass | undefined
            expect(() => {
                objCopy = OrmUtils.cloneObject(obj)
            }).not.to.throw()
            expect(() => {
                objCopy2 = obj.clone()
            }).to.throw()
            expect(objCopy).not.to.equal(obj)
            expect(objCopy).to.deep.equal(obj)
            expect(objCopy2).to.equal(undefined)
        })
    })

    describe("getArraysDiff", () => {
        it("should return array difference", () => {
            const a = [1, 2, 3]
            const b = [2, 3, 4]

            expect(OrmUtils.getArraysDiff(a, b)).to.deep.equal({
                extraItems: [1],
                missingItems: [4],
            })
            expect(OrmUtils.getArraysDiff(b, a)).to.deep.equal({
                extraItems: [4],
                missingItems: [1],
            })
        })
    })

    describe("deepValue", () => {
        it("should return the value at the given path", () => {
            expect(
                OrmUtils.deepValue({ meta: { owner: true } }, "meta.owner"),
            ).to.equal(true)
        })

        it("should return undefined when the path runs off the end of the object", () => {
            expect(OrmUtils.deepValue({ image: true }, "meta.owner")).to.be
                .undefined
            expect(OrmUtils.deepValue({ meta: null }, "meta.owner")).to.be
                .undefined
        })
    })

    describe("compare2Objects", () => {
        it("should compare two Map.", () => {
            expect(OrmUtils.deepCompare(new Map(), new Map())).to.equal(true)
            expect(
                OrmUtils.deepCompare(
                    new Map(
                        Object.entries({ prop1: "value1", prop2: "value2" }),
                    ),
                    new Map(
                        Object.entries({ prop1: "value1", prop2: "value2" }),
                    ),
                ),
            ).to.equal(true)
            expect(
                OrmUtils.deepCompare(
                    new Map(Object.entries({ prop1: "value1" })),
                    new Map(
                        Object.entries({ prop1: "value1", prop2: "value2" }),
                    ),
                ),
            ).to.equal(false)
        })

        it("should compare two Set.", () => {
            expect(OrmUtils.deepCompare(new Set(), new Set())).to.equal(true)
            expect(
                OrmUtils.deepCompare(new Set([1, 2, 3]), new Set([1, 2, 3])),
            ).to.equal(true)
            expect(
                OrmUtils.deepCompare(new Set([1, 2]), new Set([1, 2, 3])),
            ).to.equal(false)
        })

        it("should compare cross-realm Uint8Array values by content", () => {
            const crossRealmArray = runInNewContext("new Uint8Array([1, 2, 3])")

            expect(
                OrmUtils.deepCompare(
                    crossRealmArray,
                    new Uint8Array([1, 2, 3]),
                ),
            ).to.equal(true)
            expect(
                OrmUtils.deepCompare(
                    crossRealmArray,
                    new Uint8Array([1, 2, 4]),
                ),
            ).to.equal(false)
        })
    })

    describe("compareIds", () => {
        it("matches equal single ids of the same primitive type", () => {
            expect(OrmUtils.compareIds({ id: 1 }, { id: 1 })).to.equal(true)
            expect(OrmUtils.compareIds({ id: "a" }, { id: "a" })).to.equal(true)
            expect(OrmUtils.compareIds({ id: 1 }, { id: 2 })).to.equal(false)
            expect(OrmUtils.compareIds({ id: "a" }, { id: "b" })).to.equal(
                false,
            )
        })

        it("matches a string id against a numeric id when their values are equal", () => {
            // MySQL and some other drivers return bigint columns as strings, so
            // the DB-loaded id ("1") and the in-memory id (1) must still compare
            // as equal — otherwise the relation looks removed and its FK is nulled
            // (see #11773).
            expect(OrmUtils.compareIds({ id: "1" }, { id: 1 })).to.equal(true)
            expect(OrmUtils.compareIds({ id: 1 }, { id: "1" })).to.equal(true)
            expect(OrmUtils.compareIds({ id: "10" }, { id: 10 })).to.equal(true)
        })

        it("matches a decimal string id against an equal numeric id", () => {
            // Decimal/numeric keys are also returned as strings by some
            // drivers, and drivers preserve the declared scale ("70.000"), so
            // ids are compared by numeric value rather than string form.
            expect(OrmUtils.compareIds({ id: "1.5" }, { id: 1.5 })).to.equal(
                true,
            )
            expect(OrmUtils.compareIds({ id: 1.5 }, { id: "1.5" })).to.equal(
                true,
            )
            expect(OrmUtils.compareIds({ id: "70.000" }, { id: 70 })).to.equal(
                true,
            )
            expect(OrmUtils.compareIds({ id: "1.5" }, { id: 2.5 })).to.equal(
                false,
            )
        })

        it("does not treat unequal string/number ids as the same", () => {
            expect(OrmUtils.compareIds({ id: "1" }, { id: 2 })).to.equal(false)
            expect(OrmUtils.compareIds({ id: 2 }, { id: "1" })).to.equal(false)
        })

        it("returns false when either id map is null or undefined", () => {
            expect(OrmUtils.compareIds(undefined, { id: 1 })).to.equal(false)
            expect(OrmUtils.compareIds({ id: 1 }, undefined)).to.equal(false)
            expect(OrmUtils.compareIds(undefined, undefined)).to.equal(false)
            // Explicit null (distinct from undefined) must be handled too.
            expect(OrmUtils.compareIds(null, { id: 1 })).to.equal(false)
            expect(OrmUtils.compareIds({ id: 1 }, null)).to.equal(false)
            expect(OrmUtils.compareIds(null, null)).to.equal(false)
        })

        it("does not coerce non-finite numeric ids to match a string", () => {
            // NaN/Infinity are never valid ids; String(NaN) === "NaN" must not
            // make them equal to a "NaN"/"Infinity" string via the cross-type path.
            expect(OrmUtils.compareIds({ id: NaN }, { id: "NaN" })).to.equal(
                false,
            )
            expect(OrmUtils.compareIds({ id: "NaN" }, { id: NaN })).to.equal(
                false,
            )
            expect(
                OrmUtils.compareIds({ id: Infinity }, { id: "Infinity" }),
            ).to.equal(false)
        })

        it("does not coerce an unsafe-integer numeric id to match a bigint string", () => {
            // Above Number.MAX_SAFE_INTEGER a JS number cannot represent a
            // bigint exactly: the literal 9007199254740993 is actually stored
            // as 9007199254740992, so a naive String(number) coercion would
            // wrongly match the *different* bigint string "9007199254740992".
            // The safe-integer guard must reject this to avoid a false match.
            expect(
                OrmUtils.compareIds(
                    { id: 9007199254740993 },
                    { id: "9007199254740992" },
                ),
            ).to.equal(false)
            expect(
                OrmUtils.compareIds(
                    { id: "9007199254740992" },
                    { id: 9007199254740993 },
                ),
            ).to.equal(false)
            // The boundary value itself is still a safe integer and must keep
            // matching its string form.
            expect(
                OrmUtils.compareIds(
                    { id: Number.MAX_SAFE_INTEGER },
                    { id: String(Number.MAX_SAFE_INTEGER) },
                ),
            ).to.equal(true)
        })

        it("does not treat permissive numeric string forms as equal", () => {
            // Number("") === 0, Number("0x10") === 16 and Number("1e2") === 100,
            // so a non-decimal string id must not coerce to a matching number.
            expect(OrmUtils.compareIds({ id: "" }, { id: 0 })).to.equal(false)
            expect(OrmUtils.compareIds({ id: "0x10" }, { id: 16 })).to.equal(
                false,
            )
            expect(OrmUtils.compareIds({ id: "1e2" }, { id: 100 })).to.equal(
                false,
            )
        })

        it("treats a null id as a non-matching identifier", () => {
            // A null id part is not string/number, so it routes through deep
            // comparison rather than the single-id fast path.
            expect(OrmUtils.compareIds({ id: null }, { id: 1 })).to.equal(false)
            expect(OrmUtils.compareIds({ id: null }, { id: null })).to.equal(
                true,
            )
        })

        it("falls back to deep comparison for composite ids", () => {
            expect(
                OrmUtils.compareIds({ a: 1, b: 2 }, { a: 1, b: 2 }),
            ).to.equal(true)
            expect(
                OrmUtils.compareIds({ a: 1, b: 2 }, { a: 1, b: 3 }),
            ).to.equal(false)
        })
    })

    describe("normalizeWhereCriteria", () => {
        it("throws on null/undefined by default when no options are provided", () => {
            // unconfigured invalidWhereValuesBehavior defaults to "throw",
            // matching the read/find path
            expect(() =>
                OrmUtils.normalizeWhereCriteria({ name: null }),
            ).to.throw(/Null value.*'name'/)
            expect(() =>
                OrmUtils.normalizeWhereCriteria({ email: undefined }),
            ).to.throw(/Undefined value.*'email'/)
            // a criteria with no null/undefined is normalized and returned
            expect(
                OrmUtils.normalizeWhereCriteria({ name: "Alice" }),
            ).to.deep.equal({ name: "Alice" })
        })

        it("throws on null/undefined by default when empty options are provided", () => {
            expect(() =>
                OrmUtils.normalizeWhereCriteria({ name: undefined }, {}),
            ).to.throw(/Undefined value.*'name'/)
            expect(() =>
                OrmUtils.normalizeWhereCriteria({ email: null }, {}),
            ).to.throw(/Null value.*'email'/)
        })

        it("honors 'ignore' by stripping null/undefined keys", () => {
            const result = OrmUtils.normalizeWhereCriteria(
                { name: "Alice", email: null, phone: undefined },
                { null: "ignore", undefined: "ignore" },
            )
            expect(result).to.deep.equal({ name: "Alice" })
        })

        it("passes entity class instances through unchanged (only plain objects are normalized)", () => {
            class User {
                id = 1
                name = "Alice"
                parentId: number | null = null
            }
            const entity = new User()
            // an entity instance is not a plain object, so it is returned
            // untouched — its null column is not validated/stripped even under
            // "throw" (proper handling would need entity metadata)
            expect(
                OrmUtils.normalizeWhereCriteria(entity, { null: "throw" }),
            ).to.equal(entity)
        })

        it("passes primitives and atomic value-types (Date, Uint8Array) through unchanged", () => {
            const date = new Date()
            const bytes = new Uint8Array([1, 2, 3])
            expect(
                OrmUtils.normalizeWhereCriteria(date as any, { null: "throw" }),
            ).to.equal(date)
            expect(
                OrmUtils.normalizeWhereCriteria(bytes as any, {
                    null: "throw",
                }),
            ).to.equal(bytes)
            expect(
                OrmUtils.normalizeWhereCriteria(5 as any, { null: "throw" }),
            ).to.equal(5)
        })

        it("ignores the __proto__ key when iterating", () => {
            const result = OrmUtils.normalizeWhereCriteria(
                JSON.parse('{ "__proto__": { "polluted": true }, "id": 1 }'),
                {},
            ) as Record<string, unknown>
            expect(result).to.deep.equal({ id: 1 })
            // the guard must prevent a `result["__proto__"] = ...` assignment from
            // re-pointing the returned object's prototype (per-object pollution),
            // not just global Object.prototype pollution.
            expect(Object.getPrototypeOf(result)).to.equal(Object.prototype)
            expect(result.polluted).to.equal(undefined)
            expect(({} as any).polluted).to.equal(undefined)
        })
    })

    describe("isCriteriaNullOrEmpty", () => {
        it("treats null/undefined/empty-string as empty", () => {
            expect(OrmUtils.isCriteriaNullOrEmpty(null)).to.equal(true)
            expect(OrmUtils.isCriteriaNullOrEmpty(undefined)).to.equal(true)
            expect(OrmUtils.isCriteriaNullOrEmpty("")).to.equal(true)
        })

        it("treats a non-empty primitive as not empty", () => {
            expect(OrmUtils.isCriteriaNullOrEmpty(1)).to.equal(false)
            expect(OrmUtils.isCriteriaNullOrEmpty("id")).to.equal(false)
        })

        it("treats an empty plain object as empty", () => {
            expect(OrmUtils.isCriteriaNullOrEmpty({})).to.equal(true)
        })

        it("treats a non-empty plain object as not empty", () => {
            expect(OrmUtils.isCriteriaNullOrEmpty({ id: 1 })).to.equal(false)
        })

        it("treats an empty array as empty", () => {
            expect(OrmUtils.isCriteriaNullOrEmpty([])).to.equal(true)
        })

        it("only checks whole emptiness, not per-element emptiness", () => {
            // isCriteriaNullOrEmpty is deliberately shallow: a non-empty array
            // is not empty regardless of its elements. Per-element OR-branch
            // emptiness (e.g. [{}] / [[]]) is enforced where object criteria is
            // validated (EntityManager.normalizeAndValidateWhereCriteria), not
            // here — this keeps it usable for primitive id-arrays and cheap.
            expect(OrmUtils.isCriteriaNullOrEmpty([{}])).to.equal(false)
            expect(OrmUtils.isCriteriaNullOrEmpty([[]])).to.equal(false)
            expect(OrmUtils.isCriteriaNullOrEmpty([{ id: 1 }])).to.equal(false)
            expect(OrmUtils.isCriteriaNullOrEmpty([1, 2, 3])).to.equal(false)
            // a populated primitive id-list containing "" is NOT empty
            expect(OrmUtils.isCriteriaNullOrEmpty(["a", "", "c"])).to.equal(
                false,
            )
        })

        it("does not recurse on a self-referential array", () => {
            const cyclic: any[] = []
            cyclic.push(cyclic)
            // shallow check — must not throw a RangeError and a non-empty
            // (self-referential) array is not treated as empty
            expect(OrmUtils.isCriteriaNullOrEmpty(cyclic)).to.equal(false)
        })
    })
})
