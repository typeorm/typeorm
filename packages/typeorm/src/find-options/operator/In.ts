import { TypeORMError } from "../../error/TypeORMError"
import { InstanceChecker } from "../../util/InstanceChecker"
import { FindOperator } from "../FindOperator"

/**
 * Find Options Operator.
 *
 * @example
 * { someField: In([...]) }
 *
 * @param value
 */
export function In<T>(
    value: readonly T[] | FindOperator<T>,
): FindOperator<any> {
    if (
        !Array.isArray(value) &&
        !InstanceChecker.isFindOperator(value) &&
        (typeof value === "string" ||
            typeof (value as any)?.[Symbol.iterator] !== "function")
    ) {
        throw new TypeORMError(
            `In() expects an array of values, but got ${
                value === null ? "null" : typeof value
            }.`,
        )
    }

    return new FindOperator("in", value as any, true, true)
}
