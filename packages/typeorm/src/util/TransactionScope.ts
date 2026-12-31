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
let storageResolved = false

/**
 * Lazily resolves the async context storage of the current runtime.
 */
function getStorage(): TransactionScopeStorage | undefined {
    if (storageResolved) return storage

    if (PlatformTools.type === "node") {
        try {
            const { AsyncLocalStorage } = PlatformTools.load("async_hooks")
            storage = new AsyncLocalStorage()
        } catch {
            // async context tracking is not available in this runtime
        }
    }
    storageResolved = true
    return storage
}

/**
 * Returns true if the current runtime can track transaction scopes.
 */
export function isTransactionScopeSupported(): boolean {
    return getStorage() !== undefined
}

/**
 * Returns the transaction scope of the current async context, if any.
 */
export function getTransactionScope(): TransactionScope | undefined {
    return getStorage()?.getStore()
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
    const transactionStorage = getStorage()
    return transactionStorage
        ? transactionStorage.run(scope, callback)
        : callback()
}
