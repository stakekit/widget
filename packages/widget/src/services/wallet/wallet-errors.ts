import { Data } from "effect";

type WalletSwitchCommand = "account" | "chain";
type WalletSigningCommand = "message" | "transaction" | "typed-data";

type WalletCapability =
  | "connect"
  | WalletSwitchCommand
  | WalletSigningCommand
  | "decode-transaction"
  | "broadcast-transaction"
  | "typed-data";

export class WalletConnectionError extends Data.TaggedError(
  "WalletConnectionError"
)<{
  readonly cause: unknown;
  readonly operation: "connect";
}> {}

export class WalletSwitchError extends Data.TaggedError("WalletSwitchError")<{
  readonly cause: unknown;
  readonly operation: WalletSwitchCommand;
  readonly target: number | string;
}> {}

export class WalletSigningError extends Data.TaggedError("WalletSigningError")<{
  readonly cause: unknown;
  readonly operation: WalletSigningCommand;
}> {}

export class WalletDecodeError extends Data.TaggedError("WalletDecodeError")<{
  readonly cause: unknown;
}> {}

export class WalletBroadcastError extends Data.TaggedError(
  "WalletBroadcastError"
)<{
  readonly cause: unknown;
  readonly customMessage: string | null;
}> {}

/**
 * The wallet was asked to send the transaction, may have sent it, and can no
 * longer say: asking again could send a second one.
 */
export class WalletOutcomeUnknownError extends Data.TaggedError(
  "WalletOutcomeUnknownError"
)<{
  readonly cause: unknown;
}> {}

/**
 * The wallet proposed the transaction to its Safe, whose owners have yet to
 * approve it. It can still be sent, so asking again must follow this proposal
 * instead of making another.
 */
export class WalletProposalPendingError extends Data.TaggedError(
  "WalletProposalPendingError"
) {}

/**
 * Whether the wallet may have sent the transaction, or can still send it,
 * although it answered with `failure`.
 */
export const mayStillBeSent = (
  failure: unknown
): failure is WalletOutcomeUnknownError | WalletProposalPendingError =>
  failure instanceof WalletOutcomeUnknownError ||
  failure instanceof WalletProposalPendingError;

/**
 * The host's wallet can never sign this request, so asking again cannot help;
 * nothing was signed or sent. `customMessage` is the host's own.
 */
export class WalletRequestUnsupportedError extends Data.TaggedError(
  "WalletRequestUnsupportedError"
)<{
  readonly customMessage: string | null;
}> {}

/** The user declined the request in the wallet; nothing was signed or sent. */
export class WalletRequestCancelledError extends Data.TaggedError(
  "WalletRequestCancelledError"
)<{
  readonly operation: WalletSigningCommand;
}> {}

/**
 * A signing command's Wallet Command Context does not belong to the Wallet
 * Scope Owner its caller expected; nothing was signed or sent.
 */
export class WalletOwnerMismatchError extends Data.TaggedError(
  "WalletOwnerMismatchError"
)<{
  readonly operation: WalletSigningCommand;
  readonly reason: "account-changed" | "disconnected" | "network-changed";
}> {}

export class WalletCapabilityUnavailableError extends Data.TaggedError(
  "WalletCapabilityUnavailableError"
)<{
  readonly capability: WalletCapability;
  readonly connectorId: string | null;
}> {}

/** Why a Wallet Signer did not answer a signing command. */
export type WalletSignFailure =
  | WalletBroadcastError
  | WalletCapabilityUnavailableError
  | WalletDecodeError
  | WalletOutcomeUnknownError
  | WalletOwnerMismatchError
  | WalletProposalPendingError
  | WalletRequestCancelledError
  | WalletRequestUnsupportedError
  | WalletSigningError;

/** The wallet connected with an account on a test network; it was refused. */
export class WalletTestnetError extends Data.TaggedError("WalletTestnetError")<{
  readonly walletId: string;
}> {}

export class WalletRuntimeInvariantError extends Data.TaggedError(
  "WalletRuntimeInvariantError"
)<{
  readonly reason:
    | "external-provider-connector-mismatch"
    | "external-provider-connector-missing"
    | "external-provider-presence-changed"
    | "external-provider-supported-chains-update-failed";
}> {}

export class WalletIntegrationError extends Data.TaggedError(
  "WalletIntegrationError"
)<{
  readonly cause?: unknown;
  readonly message: string;
  readonly operation: string;
}> {}

/**
 * A wallet connector's connect found no injected provider for its wallet, e.g.
 * the extension was removed or disabled after the picker opened. Family
 * connectors reject `connect` with this error so the picker can tell the user
 * the wallet is not available instead of reporting a generic failure.
 */
export class WalletNotAvailableError extends Data.TaggedError(
  "WalletNotAvailableError"
)<{
  readonly walletId: string;
}> {}
