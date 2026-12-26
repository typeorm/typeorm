import type { ValueTransformer } from "../../../../../src"

export const prefixTransformer: ValueTransformer = {
    to: (value?: string | null) =>
        value === undefined || value === null ? value : `db_${value}`,
    from: (value: string | null) =>
        value === null ? value : value.replace(/^db_/, ""),
}
