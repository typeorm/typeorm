# Setup

Before working with migrations you need to setup your [DataSource](../data-source/1-data-source.md) options properly:

```ts
export default new DataSource({
    // basic setup
    synchronize: false,
    migrations: [__dirname + "/migrations/**/*{.js,.ts}"],

    // optional
    migrationsRun: false,
    migrationsTableName: "migrations",
    migrationsTransactionMode: "all",
    migrationsChecksumCheck: false,
    // migrationsExtraColumns: [{ name: "executedBy", type: "varchar", length: "255" }],

    // other options...
})
```

## `synchronise`

Turning off automatic schema synchronisation is essential for working with migrations. Otherwise they would make no sense.

## `migrations`

Defines list of migrations that need to be loaded by TypeORM. It accepts both migration classes and directories from which to load.

The easiest is to specify the directory where your migration files are located (glob patterns are supported):

```ts
migrations: [__dirname + "/migrations/**/*{.js,.ts}"]
```

Defining both `.js` and `.ts` extensions would allow you to run migrations in development and from compiled to JavaScript for production (eg. from Docker image).

Alternatively you could also specify exact classes to get more fine grained control:

```ts
import FirstMigration from "./migrations/TIMESTAMP-first-migration"
import SecondMigration from "./migrations/TIMESTAMP-second-migration"

export default new DataSource({
    migrations: [FirstMigration, SecondMigration],
})
```

but it also requires more manual work and can be error prone.

- `migrationsRun` - Indicates if [migrations](../migrations/01-why.md) should be auto-run on every application launch.

## Optional settings

### `migrationsRun`

Indicates if migrations should be auto-run on every application launch. Default: `false`

### `migrationsTableName`

You might want to specify the name of the table that will store information about executed migrations. By default it is called `'migrations'`.

```ts
migrationsTableName: "some_custom_migrations_table"
```

### `migrationsTransactionMode`

Controls transaction mode when running migrations. Possible options are:

- `all` (_default_) - wraps migrations run into a single transaction
- `none`
- `each`

### `migrationsChecksumCheck`

When a migration is executed, TypeORM stores a SHA-256 checksum of its name and the SQL sent by its `up()` method. If this option is `true`, TypeORM compares the stored checksums with the current migrations before running pending ones, and throws a `MigrationChecksumMismatchError` if the SQL of an executed migration has changed. It also throws if an executed migration was renamed but kept its timestamp, because it would run again.

```ts
migrationsChecksumCheck: true
```

Default: `false`. Checksums are stored even if the check is disabled.

The checksum covers the text of the SQL statements. It does not cover the values of bound parameters, because they can differ between runs (for example `Date.now()`), and line endings and transaction statements are ignored.

Some migrations have no checksum and are not checked:

- migrations executed before checksums were introduced, and [faked](./08-faking.md) migrations
- migrations that read from the database, because their SQL can depend on the result. This includes `SELECT` queries, writes with a `RETURNING` or `OUTPUT` clause, and query runner methods that load the current schema, such as `addColumn()` or `dropColumn()` with a table name
- all migrations on MongoDB and Spanner

:::caution
To get the current SQL, the check calls `up()` of executed migrations again, with a query runner that records SQL instead of sending it. Queries return empty results, and connections opened through `queryRunner.dataSource` are rejected. If `up()` fails for this reason, the migration is logged and skipped.

Other effects of `up()` are not prevented, such as writing files, sending HTTP requests, or using a data source imported from another module. Do not enable the check if your migrations do this.
:::

### `migrationsExtraColumns`

Declares additional columns on the migrations table for custom metadata. Values are taken from `MigrationInterface.migrationMetadata` when a migration is recorded, and are available as `metadata` on the migrations returned by `MigrationExecutor.getExecutedMigrations()`.

Extra columns are always created as nullable so they can be added to an existing, populated migrations table. A migration that does not provide a value for a column stores `NULL`. Each entry accepts `name`, `type`, and an optional `length`.

Reserved column names (`id`, `timestamp`, `name`, `executedAt`, `checksum`) are ignored, as are duplicate names (compared case-insensitively).

```ts
migrationsExtraColumns: [{ name: "executedBy", type: "varchar", length: "255" }]
```

```ts
export class CreatePost1730000000001 implements MigrationInterface {
    migrationMetadata = { executedBy: "ci" }

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ...
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // ...
    }
}
```
