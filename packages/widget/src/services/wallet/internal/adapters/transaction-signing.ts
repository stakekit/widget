import { Effect, Schema } from "effect";

import { WalletAddress } from "../../../../domain/identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../../domain/wallet/wallet-scope.ts";
import {
  isWalletRejection,
  someWalletError,
} from "../../wallet-cancellation.ts";
import {
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletIntegrationError,
  WalletOutcomeUnknownError,
  WalletOwnerMismatchError,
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

/**
 * Whether WalletConnect's SDK gave up on a request, five minutes after it was
 * sent. A page suspended for longer loses even an answer given in time, so a
 * wallet that broadcasts may have sent the transaction. The SDK gives its
 * expired pairings the same code.
 */
export const isExpiredWalletConnectRequest = (cause: unknown): boolean =>
  someWalletError(
    cause,
    ({ code, message }) =>
      code === 6 &&
      message !== undefined &&
      message.startsWith("Request expired")
  );

/**
 * Refuses a command once the wallet is on another account than its owner.
 * Wallet State follows the wallet a moment later, so a signer that reads its
 * account when a command starts checks it right before asking the wallet.
 */
export const requireOwnerAccount = (
  operation: WalletOwnerMismatchError["operation"],
  owner: WalletScopeOwner,
  current: string | null | undefined
): Effect.Effect<void, WalletOwnerMismatchError> => {
  if (!current) {
    return Effect.fail(
      new WalletOwnerMismatchError({ operation, reason: "disconnected" })
    );
  }
  const address = Schema.decodeSync(WalletAddress)(current);
  return sameWalletScopeOwner({ address, network: owner.network }, owner)
    ? Effect.void
    : Effect.fail(
        new WalletOwnerMismatchError({ operation, reason: "account-changed" })
      );
};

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
  | WalletBroadcastError
  | WalletOutcomeUnknownError
  | WalletRequestCancelledError,
  R
> =>
  sign.pipe(
    Effect.mapError((failure) =>
      failure instanceof WalletOutcomeUnknownError
        ? failure
        : signFailure(
            "transaction",
            (cause) => new WalletBroadcastError({ cause, customMessage: null })
          )(failure)
    ),
    Effect.flatMap(decodeWalletBroadcastResult)
  );
