import { Ref } from "effect";

import type { DirectTransaction } from "../../../domain/action/direct-transaction";
import type {
  DirectTransactionOutcome,
  DirectTransactionRecord,
} from "../transaction-workflow-model";

/**
 * Records what became of a Direct transaction; `null` forgets it, so it signs
 * again.
 */
export const recordDirectTransaction = (
  record: DirectTransactionRecord,
  transaction: DirectTransaction,
  outcome: Omit<DirectTransactionOutcome, "transaction"> | null
) =>
  Ref.update(record, (current) => {
    const next = new Map(current);
    if (outcome) next.set(transaction.id, { ...outcome, transaction });
    else next.delete(transaction.id);
    return next;
  });
