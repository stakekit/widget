import { Effect } from "effect";

import { isWalletRejection } from "../../wallet-cancellation.ts";
import {
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletIntegrationError,
  WalletRequestCancelledError,
  WalletSigningError,
} from "../../wallet-errors.ts";
import {
  decodeWalletBroadcastResult,
  decodeWalletSignedPayloadResult,
  type WalletBroadcastResult,
  type WalletSignedPayloadResult,
} from "../../wallet-transactions.ts";

/** Reads a wallet's rejection as a Cancelled Wallet Request, else as `failure`. */
export const signFailure =
  <Failure>(
    operation: WalletRequestCancelledError["operation"],
    failure: (cause: unknown) => Failure
  ) =>
  (cause: unknown): Failure | WalletRequestCancelledError =>
    isWalletRejection(cause)
      ? new WalletRequestCancelledError({ operation })
      : failure(cause);

/**
 * Asks a wallet SDK to sign or send; `asRejection` reads that wallet's own way
 * of declining.
 */
export const requestWallet = <A>(
  operation: string,
  call: () => Promise<A>,
  asRejection: (cause: unknown) => unknown
): Effect.Effect<A, WalletIntegrationError> =>
  Effect.tryPromise({
    try: call,
    catch: (cause) =>
      new WalletIntegrationError({
        cause: asRejection(cause),
        message: "Wallet request failed",
        operation,
      }),
  });

/** The connector has no connected wallet to sign the transaction. */
export const transactionUnavailable = (connectorId: string) =>
  new WalletCapabilityUnavailableError({
    capability: "transaction",
    connectorId,
  });

/** A transaction the wallet signed and returned without broadcasting. */
export const signedPayloadResult = <E, R>(
  sign: Effect.Effect<unknown, E, R>
): Effect.Effect<
  WalletSignedPayloadResult,
  WalletRequestCancelledError | WalletSigningError,
  R
> =>
  sign.pipe(
    Effect.mapError(
      signFailure(
        "transaction",
        (cause) => new WalletSigningError({ cause, operation: "transaction" })
      )
    ),
    Effect.flatMap(decodeWalletSignedPayloadResult)
  );

/** A transaction the wallet signed and broadcast itself. */
export const broadcastResult = <E, R>(
  sign: Effect.Effect<unknown, E, R>
): Effect.Effect<
  WalletBroadcastResult,
  WalletBroadcastError | WalletRequestCancelledError,
  R
> =>
  sign.pipe(
    Effect.mapError(
      signFailure(
        "transaction",
        (cause) => new WalletBroadcastError({ cause, customMessage: null })
      )
    ),
    Effect.flatMap(decodeWalletBroadcastResult)
  );
