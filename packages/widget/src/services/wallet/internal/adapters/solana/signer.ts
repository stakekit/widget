import type { Adapter } from "@solana/wallet-adapter-base";
import {
  type Connection,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import { Effect } from "effect";

import {
  WalletBroadcastError,
  WalletDecodeError,
  type WalletSignFailure,
} from "../../../wallet-errors.ts";
import {
  decodeWalletBroadcastResult,
  decodeWalletSignedPayloadResult,
  type WalletTransactionResult,
} from "../../../wallet-transactions.ts";
import {
  requestWallet,
  requireOwnerAccount,
  signFailure,
} from "../transaction-signing.ts";
import { asWalletRejection, isWordedDecline } from "../wallet-decline.ts";
import type { WalletSigner } from "../wallet-signer.ts";
import { decodeSolanaTransactionToBuffer } from "./transaction.ts";

export const deserializeSolanaTransaction = (
  tx: string
): Transaction | VersionedTransaction => {
  const decodedTx = decodeSolanaTransactionToBuffer(tx);
  let versionedError: unknown;

  try {
    return VersionedTransaction.deserialize(decodedTx.buffer);
  } catch (error) {
    versionedError = error;
  }

  try {
    return Transaction.from(decodedTx.buffer);
  } catch (legacyError) {
    throw new Error(
      `Failed to deserialize Solana transaction. encoding=${decodedTx.encoding} bufferLength=${decodedTx.buffer.length} VersionedTransaction error: ${
        versionedError instanceof Error
          ? versionedError.message
          : String(versionedError)
      }. Legacy Transaction error: ${
        legacyError instanceof Error ? legacyError.message : String(legacyError)
      }`
    );
  }
};

/** Many wallets send EIP-1193's wording without its code. */
export const asSolanaRejection = asWalletRejection(isWordedDecline);

/**
 * Sends through the adapter. A wallet that broadcasts itself answers with the
 * signature. For one that only signs, the adapter hands the signed
 * transaction to the connection, which keeps it here for the API to broadcast.
 */
const signOrSend = (
  adapter: Adapter,
  connection: Connection,
  transaction: Transaction | VersionedTransaction
): Promise<{ readonly hash: string } | { readonly signedTx: string }> => {
  let signedTx: string | undefined;
  const sendRawTransaction: Connection["sendRawTransaction"] = (signed) => {
    signedTx = Buffer.from(signed).toString("base64");
    return Promise.resolve(signedTx);
  };
  const signingOnly = new Proxy(connection, {
    get: (target, property, receiver): unknown =>
      property === "sendRawTransaction"
        ? sendRawTransaction
        : Reflect.get(target, property, receiver),
  });
  return adapter
    .sendTransaction(transaction, signingOnly)
    .then((hash) => (signedTx === undefined ? { hash } : { signedTx }));
};

export const makeSolanaSigner = ({
  adapter,
  connection,
}: {
  readonly adapter: Adapter;
  readonly connection: Connection;
}): WalletSigner => ({
  signTransaction: ({ owner, tx }) =>
    Effect.try({
      try: () => deserializeSolanaTransaction(tx),
      catch: (cause) => new WalletDecodeError({ cause }),
    }).pipe(
      Effect.tap(() =>
        requireOwnerAccount("transaction", owner, adapter.publicKey?.toBase58())
      ),
      Effect.flatMap((transaction) =>
        requestWallet(
          "solana-send-transaction",
          () => signOrSend(adapter, connection, transaction),
          asSolanaRejection
        ).pipe(
          Effect.mapError(
            signFailure(
              "transaction",
              (cause) =>
                new WalletBroadcastError({ cause, customMessage: null })
            )
          )
        )
      ),
      Effect.flatMap(
        (answer): Effect.Effect<WalletTransactionResult, WalletSignFailure> =>
          "signedTx" in answer
            ? decodeWalletSignedPayloadResult(answer.signedTx)
            : decodeWalletBroadcastResult(answer.hash)
      )
    ),
});
