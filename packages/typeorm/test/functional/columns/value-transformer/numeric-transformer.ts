import type { ValueTransformer } from "../../../../src/decorator/options/ValueTransformer"

export const numericTransformer: ValueTransformer = {
    to: (entityValue: number) => entityValue,
    from: (databaseValue: string) => Number(databaseValue),
}
