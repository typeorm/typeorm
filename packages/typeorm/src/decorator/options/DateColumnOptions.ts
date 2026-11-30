import type { ColumnOptions } from "./ColumnOptions"

/**
 * Describes all options of `@CreateDateColumn` and `@UpdateDateColumn`.
 */
export interface DateColumnOptions extends ColumnOptions {
    /**
     * Generates the value of the column in the application.
     * The returned value is bound as a parameter on insert and on every update,
     * soft delete, restore and upsert, instead of the database's current timestamp,
     * and no column default is created.
     * On insert, columns given the same function share one value per row.
     */
    value?: () => unknown
}
