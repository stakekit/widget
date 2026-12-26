import type { Account } from "@ledgerhq/wallet-api-client";
import {
  deserializeTransaction,
  type WalletAPIClient,
} from "@ledgerhq/wallet-api-client";
import { Effect, Schema } from "effect";

import { WalletAddress } from "../../../../../domain/identity/identifiers.ts";
import {
  type WalletScopeOwner,
  sameWalletScopeOwner,
} from "../../../../../domain/wallet/wallet-scope.ts";
import {
  WalletDecodeError,
  WalletOwnerMismatchError,
} from "../../../wallet-errors.ts";
import {
  broadcastResult,
  requestWallet,
  transactionUnavailable,
} from "../transaction-signing.ts";
import { asWalletRejection } from "../wallet-decline.ts";
import type { WalletSigner } from "../wallet-signer.ts";
import { configMeta } from "./ledger-live-connector-meta.ts";
import type { PrepareLedgerLiveTransaction } from "./prepare-ledger-live-transaction.ts";

/** Ledger Live's errors for a refusal on the device and a closed dialog. */
export const asLedgerRejection = asWalletRejection(
  ({ message, name }) =>
    name === "UserRefusedOnDevice" ||
    message === "Signature interrupted by user" ||
    message === "Canceled by user"
);

/** The account selected in the connector, and the Network it is used on. */
export type LedgerSelection = Readonly<{
  account: Pick<Account, "address" | "id" | "parentAccountId">;
  network: WalletScopeOwner["network"];
}>;

/**
 * Signs with the account selected when the command starts. Wallet State can
 * lag behind a switch, so it must still be the command's owner.
 */
export const makeLedgerSigner = ({
  prepareTransaction,
  selection,
  walletApiClient,
}: {
  readonly prepareTransaction: PrepareLedgerLiveTransaction;
  readonly selection: () => LedgerSelection | undefined;
  readonly walletApiClient: Pick<WalletAPIClient, "transaction">;
}): WalletSigner => ({
  signTransaction: Effect.fn("signLedgerTransaction")(function* ({
    owner,
    ...input
  }) {
    const selected = selection();
    if (!selected) return yield* transactionUnavailable(configMeta.id);
    const { account, network } = selected;
    const address = Schema.decodeSync(WalletAddress)(account.address);
    if (!sameWalletScopeOwner({ address, network }, owner)) {
      return yield* new WalletOwnerMismatchError({
        operation: "transaction",
        reason:
          network === owner.network ? "account-changed" : "network-changed",
      });
    }

    const prepared = yield* prepareTransaction({
      family: input.family,
      network: input.network,
      tx: input.tx,
      ...(input.family === "yield" ? { txMeta: input.txMeta } : {}),
    }).pipe(Effect.mapError((cause) => new WalletDecodeError({ cause })));
    const transaction = yield* Effect.try({
      try: () => deserializeTransaction(prepared),
      catch: (cause) => new WalletDecodeError({ cause }),
    });

    return yield* broadcastResult(
      requestWallet(
        "ledger-sign-and-broadcast",
        () =>
          walletApiClient.transaction.signAndBroadcast(
            // Token accounts sign through the account that holds them.
            account.parentAccountId ?? account.id,
            transaction,
            input.ledgerHwAppId ? { hwAppId: input.ledgerHwAppId } : undefined
          ),
        asLedgerRejection
      )
    );
  }),
});
