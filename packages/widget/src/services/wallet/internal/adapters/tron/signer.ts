import { Effect, Schema } from "effect";

import { WalletDecodeError } from "../../../wallet-errors.ts";
import {
  requestWallet,
  requireOwnerAccount,
  signedPayloadResult,
} from "../transaction-signing.ts";
import { asWalletRejection, isWordedDecline } from "../wallet-decline.ts";
import type { WalletSigner } from "../wallet-signer.ts";
import { unsignedTronTransactionCodec } from "./transaction.ts";
import type { TronWallet } from "./tron-connector-meta.ts";

/**
 * How the wallets word a decline beside the shared wording: TronLink signing and connecting,
 * Bitget connecting, and the Ledger adapter's closed account picker. A Ledger
 * device refuses with APDU status 0x6985.
 */
const declineMessages: ReadonlySet<unknown> = new Set([
  "Confirmation declined by user",
  "The user rejected connection.",
  "The connection request is canceled by user.",
  "Operation is canceled.",
]);
export const asTronRejection = asWalletRejection(
  (error) =>
    isWordedDecline(error) ||
    declineMessages.has(error.message) ||
    error.statusCode === 0x69_85
);

const encodeSigned = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

export const makeTronSigner = (
  wallet: Pick<TronWallet, "address" | "signTransaction">
): WalletSigner => ({
  signTransaction: ({ owner, tx }) =>
    Schema.decodeEffect(Schema.fromJsonString(unsignedTronTransactionCodec))(
      tx
    ).pipe(
      Effect.mapError((cause) => new WalletDecodeError({ cause })),
      Effect.tap(() =>
        requireOwnerAccount("transaction", owner, wallet.address())
      ),
      Effect.flatMap((transaction) =>
        signedPayloadResult(
          requestWallet(
            "tron-sign-transaction",
            () => wallet.signTransaction(transaction),
            asTronRejection
          ).pipe(Effect.flatMap(encodeSigned))
        )
      )
    ),
});
