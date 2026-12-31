import type { Adapter } from "@solana/wallet-adapter-base";
import {
  type Connection,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import base58 from "bs58";
import { Effect, Option, Schema } from "effect";

import { someWalletError } from "../../../wallet-cancellation.ts";
import {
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
import { WalletConnectSolanaAdapter } from "../../runtime/solana-wallet-connect-adapter.ts";
import {
  broadcastFailure,
  requestWallet,
  requireOwnerAccount,
  sendFailure,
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

/** The adapters' errors for a request they never made, or only to sign. */
const notSentErrors: ReadonlySet<string> = new Set([
  "WalletAccountError",
  "WalletConfigError",
  "WalletNotConnectedError",
  "WalletSignTransactionError",
]);

/**
 * JSON-RPC's and EIP-1193's codes that refuse the request itself, as Phantom
 * documents them: a malformed or unsupported one, one behind another still
 * open, or an unauthorized account. A node's codes for a transaction it
 * refused at preflight are the same -32002 and -32003. The others are the
 * Mobile Wallet Adapter SDK's for an app that never joined. An invalid input
 * (-32000), an internal error (-32603) and a lost network (4900) tell nothing.
 */
const notSentCodes: ReadonlySet<string> = new Set([
  "-32700",
  "-32600",
  "-32601",
  "-32602",
  "-32002",
  "-32003",
  "4100",
  "4200",
  "ERROR_FORBIDDEN_WALLET_BASE_URL",
  "ERROR_LOOPBACK_ACCESS_BLOCKED",
  "ERROR_SECURE_CONTEXT_REQUIRED",
  "ERROR_SESSION_TIMEOUT",
  "ERROR_WALLET_NOT_FOUND",
]);

/**
 * A node's words for a transaction it refused at preflight, and the Mobile
 * Wallet Adapter SDK's for no account, an app that sends nothing, and a session
 * that ended before the app joined.
 */
const notSentMessage =
  /Transaction simulation failed|^Wallet not connected$|^connected wallet does not support signAndSendTransaction$|^The wallet session (?:dropped unexpectedly|was closed before connection)/;

/** A node's preflight refusal of a transaction that already landed. */
const landedMessage = /transaction has already been processed/i;

/**
 * Whether a wallet that broadcasts itself surely sent nothing. The Mobile
 * Wallet Adapter protocol says so with ERROR_AUTHORIZATION_FAILED (-1) and
 * ERROR_INVALID_PAYLOADS (-2), not with ERROR_NOT_SUBMITTED (-4), which an app
 * also answers when its node timed out.
 */
const wasNotSent = (cause: unknown) =>
  someWalletError(
    cause,
    ({ code, message, name }) =>
      (name !== undefined && notSentErrors.has(name)) ||
      (code !== undefined && notSentCodes.has(String(code))) ||
      (name === "SolanaMobileWalletAdapterProtocolError" &&
        (code === -1 || code === -2)) ||
      (message !== undefined && notSentMessage.test(message))
  ) &&
  !someWalletError(
    cause,
    ({ message }) => message !== undefined && landedMessage.test(message)
  );

const signAndSendFeature = "solana:signAndSendTransaction";

/**
 * Whether the adapter asks its wallet only to sign, so no failure follows a
 * send. A Wallet Standard adapter does when the wallet or its account cannot
 * send. The Mobile Wallet Adapter knows only once its app answered, and names
 * the failure of one that only signs `WalletSignTransactionError`.
 */
const onlySigns = (adapter: Adapter): boolean => {
  if (adapter instanceof WalletConnectSolanaAdapter) return true;
  if (!("standard" in adapter)) return false;
  const { accounts, features } = adapter.wallet;
  const selected = adapter.publicKey?.toBase58();
  return (
    !(signAndSendFeature in features) ||
    accounts.some(
      (account) =>
        account.address === selected &&
        !account.features.includes(signAndSendFeature)
    )
  );
};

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
      Effect.flatMap((transaction) => {
        const signsOnly = onlySigns(adapter);
        return requestWallet(
          "solana-send-transaction",
          () => signOrSend(adapter, connection, transaction),
          asSolanaRejection
        ).pipe(
          Effect.mapError((failure) =>
            broadcastFailure(
              signsOnly ? failure : sendFailure(wasNotSent)(failure)
            )
          ),
          Effect.raceFirst(authorizationRefused(adapter))
        );
      }),
      Effect.flatMap(
        (answer): Effect.Effect<WalletTransactionResult, WalletSignFailure> =>
          "signedTx" in answer
            ? decodeWalletSignedPayloadResult(answer.signedTx)
            : broadcastSignature(answer.hash)
      )
    ),
});
