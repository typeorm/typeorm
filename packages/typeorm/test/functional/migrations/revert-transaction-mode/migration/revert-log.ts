/**
 * Records whether each migration's `down` was executed inside a transaction.
 */
export const revertLog: { name: string; inTransaction: boolean }[] = []
