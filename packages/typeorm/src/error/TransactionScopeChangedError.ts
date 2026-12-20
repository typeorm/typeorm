import { TypeORMError } from "./TypeORMError"

/**
 * Thrown when a query is attempted after its transaction scope has ended or changed.
 */
export class TransactionScopeChangedError extends TypeORMError {
    constructor() {
        super(
            `Transaction scope has changed or ended. Cannot execute query on a finished transaction.`,
        )
    }
}
