import { Effect, Schema } from "effect";

import { WalletAddress } from "../../../../domain/identity/identifiers.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../../../domain/wallet/wallet-scope.ts";
import { isWalletRejection } from "../../wallet-cancellation.ts";
import {
  mayStillBeSent,
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletIntegrationError,
  WalletOutcomeUnknownError,
  WalletOwnerMismatchError,
  type WalletProposalPendingError,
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

/**
 * What became of a request that signs and sends in one. Unless the user
 * refused it or it surely failed before the send, the transaction may be sent,
 * so it is not asked again.
 */
export const sendFailure =
  (wasNotSent: (cause: unknown) => boolean) =>
  (error: WalletIntegrationError) =>
    isWalletRejection(error.cause) || wasNotSent(error.cause)
      ? error
      : new WalletOutcomeUnknownError({ cause: error.cause });

/** Keeps an unknown outcome, and reads any other failure as nothing sent. */
export const broadcastFailure = (
  failure: unknown
):
  | WalletBroadcastError
  | WalletOutcomeUnknownError
  | WalletProposalPendingError
  | WalletRequestCancelledError =>
  mayStillBeSent(failure)
    ? failure
    : signFailure(
        "transaction",
        (cause) => new WalletBroadcastError({ cause, customMessage: null })
      )(failure);

/** A transaction the wallet signed and broadcast itself. */
export const broadcastResult = <E, R>(
  sign: Effect.Effect<unknown, E, R>
): Effect.Effect<
  WalletBroadcastResult,
  | WalletBroadcastError
  | WalletOutcomeUnknownError
  | WalletProposalPendingError
  | WalletRequestCancelledError,
  R
> =>
  sign.pipe(
    Effect.mapError(broadcastFailure),
    Effect.flatMap(decodeWalletBroadcastResult)
  );
