import type { Adapter } from "@solana/wallet-adapter-base";
import {
  type Connection,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import base58 from "bs58";
import { Effect, Option, Schema } from "effect";

import {
  WalletBroadcastError,
  WalletDecodeError,
  WalletIntegrationError,
  WalletOutcomeUnknownError,
  WalletOwnerMismatchError,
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

/**
 * Many wallets send EIP-1193's wording without its code. The Mobile Wallet
 * Adapter protocol has a code of its own for each kind of request, and its SDK
 * one for a dialog the user closed before the app had any.
 */
const rejectionWithMobileCode = (declined: number) =>
  asWalletRejection(
    (error) =>
      isWordedDecline(error) ||
      (error.name === "SolanaMobileWalletAdapterProtocolError" &&
        error.code === declined) ||
      (error.name === "SolanaMobileWalletAdapterError" &&
        error.code === "ERROR_ASSOCIATION_CANCELLED")
  );
/** ERROR_NOT_SIGNED */
const asSolanaRejection = rejectionWithMobileCode(-3);
/** ERROR_AUTHORIZATION_FAILED */
export const asSolanaConnectRejection = rejectionWithMobileCode(-1);

const signatureLength = 64;
const decodeBase64 = Schema.decodeUnknownOption(Schema.Uint8ArrayFromBase64);

/**
 * The base58 signature a wallet answered for a transaction it sent. The Mobile
 * Wallet Adapter answers in base64, which no RPC finds a transaction by.
 */
const toSignature = (answer: string): Option.Option<string> =>
  base58.decodeUnsafe(answer)?.length === signatureLength
    ? Option.some(answer)
    : decodeBase64(answer).pipe(
        Option.filter(({ length }) => length === signatureLength),
        Option.map((bytes) => base58.encode(bytes))
      );

const broadcastSignature = (answer: string) =>
  Option.match(toSignature(answer), {
    onNone: () =>
      Effect.fail(
        new WalletOutcomeUnknownError({
          cause: new WalletIntegrationError({
            message: "The wallet answered without a transaction signature",
            operation: "solana-send-transaction",
          }),
        })
      ),
    onSome: decodeWalletBroadcastResult,
  });

/**
 * Fails once the Mobile Wallet Adapter's wallet refuses the authorization of
 * a request, which is before it signs; the SDK leaves such a request pending.
 * Only then is an adapter disconnected while it still has its account.
 */
const authorizationRefused = (adapter: Adapter) =>
  Effect.callback<never, WalletOwnerMismatchError>((resume) => {
    const onDisconnect = () => {
      if (adapter.connected || !adapter.publicKey) return;
      resume(
        Effect.fail(
          new WalletOwnerMismatchError({
            operation: "transaction",
            reason: "disconnected",
          })
        )
      );
    };
    adapter.on("disconnect", onDisconnect);
    return Effect.sync(() => {
      adapter.off("disconnect", onDisconnect);
    });
  });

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
        requireOwnerAccount(
          "transaction",
          owner,
          adapter.connected ? adapter.publicKey?.toBase58() : null
        )
      ),
      Effect.flatMap((transaction) =>
        requestWallet(
          "solana-send-transaction",
          () => signOrSend(adapter, connection, transaction),
          asSolanaRejection
        ).pipe(
          Effect.mapError((failure) =>
            failure.cause instanceof WalletOutcomeUnknownError
              ? failure.cause
              : signFailure(
                  "transaction",
                  (cause) =>
                    new WalletBroadcastError({ cause, customMessage: null })
                )(failure)
          ),
          Effect.raceFirst(authorizationRefused(adapter))
        )
      ),
      Effect.flatMap(
        (answer): Effect.Effect<WalletTransactionResult, WalletSignFailure> =>
          "signedTx" in answer
            ? decodeWalletSignedPayloadResult(answer.signedTx)
            : broadcastSignature(answer.hash)
      )
    ),
});
