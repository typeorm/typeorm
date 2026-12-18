/**
 * Describes all options for PrimaryGeneratedColumn decorator with numeric uuid strategy.
 */
export interface PrimaryGeneratedColumnUUIDOptions {
    /**
     * Column name in the database.
     */
    name?: string

    /**
     * Column comment. Not supported by all database types.
     */
    comment?: string

    /**
     * Name of the primary key constraint.
     */
    primaryKeyConstraintName?: string

    /**
     * SQL function that generates the value in the database,
     * for example `() => "uuidv7()"` on PostgreSQL 18.
     * Defaults to the driver's own generator.
     */
    default?: () => string
}
