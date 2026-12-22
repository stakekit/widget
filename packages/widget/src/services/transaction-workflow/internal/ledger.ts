import { Effect, Ref } from "effect";
import { isHex } from "viem";

import type { DirectTransaction } from "../../../domain/action/direct-transaction.ts";
import type { EvmRpc, EvmSender } from "../../evm-rpc/evm-rpc.ts";
import type {
  DirectTransactionLedger,
  DirectTransactionRecord,
} from "../transaction-workflow-model.ts";

/**
 * Records what became of a Direct transaction; `null` forgets it, so it signs
 * again.
 */
export const recordDirectTransaction = (
  ledger: DirectTransactionLedger,
  transaction: DirectTransaction,
  record: Omit<DirectTransactionRecord, "transaction"> | null
) =>
  Ref.update(ledger, (current) => {
    const next = new Map(current);
    if (record) next.set(transaction.id, { ...record, transaction });
    else next.delete(transaction.id);
    return next;
  });

/**
 * Who sent `hash`, for a sent transaction the Ledger still holds by it: read
 * once, while the node still knows the hash, and kept with the record.
 */
export const rememberSender = Effect.fnUntraced(function* (
  evmRpc: EvmRpc["Service"],
  ledger: DirectTransactionLedger,
  { chainId, id }: DirectTransaction,
  hash: string
): Effect.fn.Return<EvmSender | null> {
  const known = (yield* Ref.get(ledger)).get(id);
  if (known?.hash === hash && known.sender) return known.sender;
  if (!isHex(hash)) return null;
  const sender = yield* evmRpc.findSender({ chainId, hash });
  if (sender) {
    yield* Ref.update(ledger, (current) => {
      const record = current.get(id);
      return record?.hash === hash
        ? new Map(current).set(id, { ...record, sender })
        : current;
    });
  }
  return sender;
});
