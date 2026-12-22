import { Context, Layer } from "effect";

import {
  type WalletScopeOwner,
  walletScopeOwnerId,
} from "../../domain/wallet/wallet-scope.ts";
import {
  type DirectTransactionLedger,
  makeDirectTransactionLedger,
} from "./transaction-workflow-model.ts";

/**
 * Keeps each Direct Transaction Ledger as long as its Review can be returned
 * to: by the Review's history entry, which outlives the Layout that shows it.
 * Submitting an intake, even the same one again, opens another entry, and so
 * starts another Ledger; no wallet but its own ever finds it.
 */
export class DirectTransactionLedgers extends Context.Service<
  DirectTransactionLedgers,
  {
    /** The Ledger of the Review `entry` shows to `owner`. */
    readonly of: (
      entry: object,
      owner: WalletScopeOwner
    ) => DirectTransactionLedger;
  }
>()(
  "@stakekit/widget/services/transaction-workflow/direct-transaction-ledgers/DirectTransactionLedgers"
) {
  static readonly layer = Layer.sync(DirectTransactionLedgers, () => {
    const entries = new WeakMap<object, Map<string, DirectTransactionLedger>>();
    return DirectTransactionLedgers.of({
      of: (entry, owner) => {
        const ledgers =
          entries.get(entry) ?? new Map<string, DirectTransactionLedger>();
        entries.set(entry, ledgers);
        const id = walletScopeOwnerId(owner);
        const ledger = ledgers.get(id) ?? makeDirectTransactionLedger();
        ledgers.set(id, ledger);
        return ledger;
      },
    });
  });
}
