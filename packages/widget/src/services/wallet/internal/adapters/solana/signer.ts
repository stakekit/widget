import type { Adapter } from "@solana/wallet-adapter-base";
import {
  type Connection,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import { Effect } from "effect";

import { WalletDecodeError } from "../../../wallet-errors.ts";
import { broadcastResult, requestWallet } from "../transaction-signing.ts";
import { asWalletRejection } from "../wallet-decline.ts";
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

/** EIP-1193's wording, which some wallets send without its code. */
export const asSolanaRejection = asWalletRejection(
  ({ message }) => message === "User rejected the request."
);

export const makeSolanaSigner = ({
  adapter,
  connection,
}: {
  readonly adapter: Adapter;
  readonly connection: Connection;
}): WalletSigner => ({
  signTransaction: ({ tx }) =>
    Effect.try({
      try: () => deserializeSolanaTransaction(tx),
      catch: (cause) => new WalletDecodeError({ cause }),
    }).pipe(
      Effect.flatMap((transaction) =>
        broadcastResult(
          requestWallet(
            "solana-send-transaction",
            () => adapter.sendTransaction(transaction, connection),
            asSolanaRejection
          )
        )
      )
    ),
});
