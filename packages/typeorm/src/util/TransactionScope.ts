import { PlatformTools } from "../platform/PlatformTools"

/**
 * Tracks the transaction a code path was started from. Used to tell an awaited
 * dataSource.transaction() call inside a transaction callback (a nested
 * transaction) apart from a concurrent independent transaction.
 */
export interface TransactionScope {
    dataSource: unknown
    active: boolean
}

interface TransactionScopeStorage {
    getStore(): TransactionScope | undefined
    run<T>(scope: TransactionScope, callback: () => T): T
}

let storage: TransactionScopeStorage | undefined

try {
    // async context tracking is only available on Node.js
    const { AsyncLocalStorage } = PlatformTools.load("async_hooks")
    storage = new AsyncLocalStorage()
} catch {
    // platforms without async context tracking use the regular handling
}

/**
 * Returns the transaction scope of the current async context, if any.
 */
export function getTransactionScope(): TransactionScope | undefined {
    return storage?.getStore()
}

/**
 * Runs the given callback inside the given transaction scope.
 *
 * @param scope
 * @param callback
 */
export function runInTransactionScope<T>(
    scope: TransactionScope,
    callback: () => Promise<T>,
): Promise<T> {
    return storage ? storage.run(scope, callback) : callback()
}
