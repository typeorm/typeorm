# Reverting

If for some reason you want to revert the changes, you can run:

```shell
typeorm migration:revert -- -d path-to-datasource-config
```

This command will execute `down` in the latest executed migration.

If you need to revert multiple migrations you must call this command multiple times.

By default, the migration is reverted within a transaction. You can change this with the `--transaction` flag, or for a single migration by setting its `transaction` property (in the `each` or `none` transaction mode) - see [transaction modes](./08-faking.md#transaction-modes).
