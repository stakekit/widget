import type BigNumber from "bignumber.js";
import { Data, type DateTime, Match, Ref, type Schema } from "effect";

import type { DirectTransaction } from "../../domain/action/direct-transaction.ts";
import type { Action as BorrowAction } from "../../domain/borrow/action.ts";
import type { Transaction as BorrowTransaction } from "../../domain/borrow/transaction.ts";
import type {
  ActionTransaction,
  YieldAction,
} from "../../domain/earn/action-models.ts";
import type { ConfidentialPreparation } from "../../domain/earn/confidential-vault.ts";
import type { ConfidentialChainId } from "../../domain/earn/confidential.ts";
import type { UnsuccessfulExternalStatus } from "../../domain/earn/external-request.ts";
import { toRepresentationNumber } from "../../domain/finance/exact.ts";
import type {
  TransactionHash,
  TransactionId,
  TransactionWorkflowId,
} from "../../domain/identity/identifiers.ts";
import type { Network } from "../../domain/network/network.ts";
import { WalletScopeKey } from "../../domain/wallet/wallet-scope.ts";
import type { EvmRpcError, EvmSender } from "../evm-rpc/evm-rpc.ts";
import { ExternalProviderError } from "../wallet/external-provider.ts";
import type {
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletDecodeError,
  WalletOutcomeUnknownError,
  WalletRequestCancelledError,
  WalletRuntimeInvariantError,
  WalletSigningError,
} from "../wallet/wallet-errors.ts";
import type { YieldActionMeta } from "../wallet/wallet-transactions.ts";

export type DirectTransactionRecord = Readonly<{
  readonly _tag: "Confirmed" | "Sent";
  readonly hash: TransactionHash;
  /** Who sent it, to follow it when the user replaced it; missing if unread. */
  readonly sender?: EvmSender | undefined;
  /** What was sent, so a later confirm can resume it without planning again. */
  readonly transaction: DirectTransaction;
}>;

/**
 * The Direct transactions already broadcast for one Review. It outlives each
 * workflow, so confirming again resumes them instead of signing them again.
 */
export type DirectTransactionLedger = Ref.Ref<
  ReadonlyMap<DirectTransaction["id"], DirectTransactionRecord>
> & {
  /**
   * What a host wallet, which may deduplicate requests by ID, knows each
   * send by whose outcome is still open.
   */
  readonly requestIds: Ref.Ref<
    ReadonlyMap<DirectTransaction["id"], TransactionId>
  >;
};

export const makeDirectTransactionLedger = (): DirectTransactionLedger =>
  Object.assign(
    Ref.makeUnsafe<
      ReadonlyMap<DirectTransaction["id"], DirectTransactionRecord>
    >(new Map()),
    {
      requestIds: Ref.makeUnsafe<
        ReadonlyMap<DirectTransaction["id"], TransactionId>
      >(new Map()),
    }
  );

type YieldTransactionWorkflowInputFields = {
  readonly actionMeta: YieldActionMeta;
  /** An action resumed from Activity, even if no prior step is in the list. */
  readonly continuation?: boolean;
  /**
   * When this device asked for the action's preview, just before its payloads
   * were made; null for one that was only listed, which is read before it is
   * signed.
   */
  readonly previewedAt?: DateTime.Utc | null;
  readonly transactions: YieldAction["transactions"];
  readonly walletScope: WalletScopeKey;
  readonly yieldId: YieldAction["yieldId"];
};

export class YieldTransactionWorkflowInput extends Data.TaggedClass(
  "Yield"
)<YieldTransactionWorkflowInputFields> {
  constructor(input: YieldTransactionWorkflowInputFields) {
    super({
      actionMeta: { ...input.actionMeta },
      continuation: input.continuation ?? false,
      previewedAt: input.previewedAt ?? null,
      transactions: [...input.transactions],
      walletScope: new WalletScopeKey(input.walletScope),
      yieldId: input.yieldId,
    });
  }
}

type YieldTransactionWorkflowProviderDetail = {
  readonly address?: string | undefined;
  readonly logo?: string | undefined;
  readonly name: string;
  readonly rewardRate?: BigNumber | number | undefined;
  readonly rewardType?: string | undefined;
  readonly website?: string | undefined;
};

type YieldActionFacts = {
  readonly inputToken: YieldActionMeta["inputToken"];
  readonly providersDetails:
    | ReadonlyArray<YieldTransactionWorkflowProviderDetail>
    | null
    | undefined;
};

export const makeYieldTransactionWorkflowInput = ({
  action,
  inputToken,
  previewedAt,
  providersDetails,
  walletScope,
}: YieldActionFacts & {
  readonly action: YieldAction;
  readonly previewedAt: DateTime.Utc | null;
  readonly walletScope: WalletScopeKey;
}) =>
  new YieldTransactionWorkflowInput({
    actionMeta: {
      actionId: action.id,
      actionType: action.type,
      address: action.address,
      amount: action.amount?.toFixed() ?? null,
      amountRaw: action.amountRaw?.toString() ?? null,
      rawArguments: action.rawArguments,
      yieldId: action.yieldId,
      inputToken,
      providersDetails:
        providersDetails?.map((provider) => ({
          name: provider.name,
          address: provider.address,
          rewardRate:
            provider.rewardRate === undefined
              ? undefined
              : toRepresentationNumber(provider.rewardRate),
          rewardType: provider.rewardType,
          website: provider.website,
          logo: provider.logo,
        })) ?? [],
    },
    continuation: action.status === "WAITING_FOR_NEXT",
    previewedAt,
    transactions: action.transactions,
    walletScope,
    yieldId: action.yieldId,
  });

type ConfidentialTransactionWorkflowInputFields = YieldActionFacts & {
  /** Run after preparation, before the action's own transactions. */
  readonly conversion: ReadonlyArray<DirectTransaction>;
  /**
   * An instant exit's unwrap is finalized in the same workflow: once it
   * confirms, the workflow decrypts the unwrapped amount on this chain and
   * withdraws it.
   */
  readonly finalizeUnwrap?: Readonly<{
    readonly chainId: ConfidentialChainId;
  }> | null;
  readonly ledger: DirectTransactionLedger;
  readonly preparation: ConfidentialPreparation;
  /**
   * The action Review already created from `preparation`, if it could; the
   * workflow then only checks the balance it spends instead of preparing it
   * again.
   */
  readonly prepared?: YieldAction | null;
  readonly walletScope: WalletScopeKey;
  readonly yieldId: YieldAction["yieldId"];
};

/**
 * A Yield workflow for a confidential vault: its action exists only once
 * the workflow has encrypted or decrypted the amount and previewed it.
 */
export class ConfidentialTransactionWorkflowInput extends Data.TaggedClass(
  "Confidential"
)<ConfidentialTransactionWorkflowInputFields> {
  constructor(input: ConfidentialTransactionWorkflowInputFields) {
    super({
      conversion: [...input.conversion],
      finalizeUnwrap: input.finalizeUnwrap ?? null,
      inputToken: input.inputToken,
      ledger: input.ledger,
      preparation: input.preparation,
      prepared: input.prepared ?? null,
      providersDetails: input.providersDetails,
      walletScope: new WalletScopeKey(input.walletScope),
      yieldId: input.yieldId,
    });
  }
}

type BorrowTransactionWorkflowInputFields = {
  readonly action: BorrowAction;
  readonly walletScope: WalletScopeKey;
};

export class BorrowTransactionWorkflowInput extends Data.TaggedClass(
  "Borrow"
)<BorrowTransactionWorkflowInputFields> {
  constructor(input: BorrowTransactionWorkflowInputFields) {
    super({
      action: { ...input.action },
      walletScope: new WalletScopeKey(input.walletScope),
    });
  }
}

export type TransactionWorkflowInput =
  | YieldTransactionWorkflowInput
  | ConfidentialTransactionWorkflowInput
  | BorrowTransactionWorkflowInput;

export class TransactionWorkflowInputError extends Data.TaggedError(
  "TransactionWorkflowInputError"
)<{
  readonly message: string;
  readonly workflowId: TransactionWorkflowId;
}> {}

/** The workflow could not prepare its action. */
export class TransactionPrepareError extends Data.TaggedError(
  "TransactionPrepareError"
)<{
  readonly cause: unknown;
  readonly message: string;
  /**
   * Set when the API refused to create the action: the Rich Error Identity of
   * an error of its own, whose copy the error dialog shows, or null.
   */
  readonly refused: Readonly<{ readonly refusal: string | null }> | null;
  /** False when the request itself is invalid or refused. */
  readonly retryable: boolean;
  readonly workflowId: TransactionWorkflowId;
}> {}

type TransactionWorkflowTransactionId =
  | ActionTransaction["id"]
  | DirectTransaction["id"]
  | BorrowTransaction["id"];

type WorkflowErrorFields = {
  readonly batchId: string;
  readonly cause?: unknown;
  readonly message: string;
  readonly transactionId: TransactionWorkflowTransactionId | null;
  readonly workflowId: TransactionWorkflowId;
};

export type TransactionSignWalletOperationCause =
  | WalletBroadcastError
  | WalletCapabilityUnavailableError
  | WalletDecodeError
  | WalletRequestCancelledError
  | WalletSigningError;

export type TransactionSignFailureReason =
  | {
      readonly _tag: "WalletUnavailable";
      readonly cause?: WalletRuntimeInvariantError;
      readonly detail:
        | "account-changed"
        | "disconnected"
        | "network-changed"
        | "state-unavailable";
    }
  | { readonly _tag: "MissingUnsignedPayload" }
  | { readonly _tag: "MissingBorrowMeta" }
  | {
      readonly _tag: "UnsupportedBorrowSigningFormat";
      readonly signingFormat: Exclude<
        NonNullable<BorrowTransaction["signingFormat"]>,
        "EIP712_TYPED_DATA" | "EVM_TRANSACTION"
      >;
    }
  | { readonly _tag: "DecodeFailed"; readonly cause: Schema.SchemaError }
  /** The step, or its payload, is for another account or chain. */
  | { readonly _tag: "OutsideWalletScope" }
  /** A Direct transaction's gas or fees could not be estimated. */
  | { readonly _tag: "EstimateFailed"; readonly cause: EvmRpcError }
  /** The user declined in the wallet; nothing was signed or sent. */
  | {
      readonly _tag: "WalletRequestCancelled";
      /** Its payload expired meanwhile, so asking again cannot help. */
      readonly expired: boolean;
      readonly operation: "message" | "transaction" | "typed-data";
    }
  | {
      readonly _tag: "WalletOperationFailed";
      readonly cause: TransactionSignWalletOperationCause;
      readonly operation: "message" | "transaction" | "typed-data";
    }
  /** The host can never sign it, so it is not asked again; nothing was sent. */
  | {
      readonly _tag: "WalletRequestUnsupported";
      readonly customMessage: string | null;
    }
  /** The wallet may have sent it and can't say, so it is never asked again. */
  | {
      readonly _tag: "WalletOutcomeUnknown";
      readonly cause: WalletOutcomeUnknownError;
    }
  /**
   * The wallet proposed it to a Safe whose owners have yet to approve it: not
   * a failure, and asking again follows the same proposal.
   */
  | { readonly _tag: "WalletProposalPending" }
  /**
   * The action could not be read again before its next step is signed;
   * retrying reads it again, never signs unread.
   */
  | { readonly _tag: "NextStepUnavailable"; readonly cause: unknown }
  /**
   * The action no longer offers this step to sign, or offers a changed
   * payload: only a fresh Review can replace it.
   */
  | { readonly _tag: "NextStepInvalid" }
  /** The step's payload expired while it waited: a fresh Review rebuilds it. */
  | { readonly _tag: "NextStepExpired" };

const transactionSignFailureMessage = (
  reason: TransactionSignFailureReason
): string =>
  Match.valueTags(reason, {
    WalletUnavailable: ({ detail }) =>
      Match.value(detail).pipe(
        Match.when(
          "state-unavailable",
          () => "Wallet state is unavailable for transaction signing."
        ),
        Match.when(
          "disconnected",
          () => "Wallet is not connected for transaction signing."
        ),
        Match.when(
          "network-changed",
          () => "Wallet network changed during transaction execution."
        ),
        Match.when(
          "account-changed",
          () => "Wallet account changed during transaction execution."
        ),
        Match.exhaustive
      ),
    MissingUnsignedPayload: () => "The transaction has no unsigned payload.",
    MissingBorrowMeta: () =>
      "Borrow action metadata is unavailable for signing.",
    UnsupportedBorrowSigningFormat: () =>
      "This borrow transaction requires an unsupported signing method.",
    DecodeFailed: () => "The transaction payload could not be decoded.",
    OutsideWalletScope: () =>
      "The transaction is outside its captured wallet scope.",
    EstimateFailed: () => "The transaction could not be estimated.",
    WalletRequestCancelled: () => "The request was cancelled in the wallet.",
    WalletRequestUnsupported: () => "The wallet can never sign the request.",
    WalletOutcomeUnknown: () =>
      "The wallet may have sent the transaction without saying so.",
    WalletProposalPending: () =>
      "The Safe's owners have not approved the transaction yet.",
    NextStepUnavailable: () => "The action could not be read before signing.",
    NextStepInvalid: () => "The action's next step can no longer be signed.",
    NextStepExpired: () => "The action's next step payload expired.",
    WalletOperationFailed: ({ operation }) =>
      Match.value(operation).pipe(
        Match.when("transaction", () => "Transaction signing failed."),
        Match.when("typed-data", () => "Typed data signing failed."),
        Match.when("message", () => "Message signing failed."),
        Match.exhaustive
      ),
  });

export class TransactionSignError extends Data.TaggedError(
  "TransactionSignError"
)<{
  readonly batchId: string;
  readonly message: string;
  readonly network: Network;
  readonly reason: TransactionSignFailureReason;
  readonly transactionId: TransactionWorkflowTransactionId | null;
  readonly workflowId: TransactionWorkflowId;
}> {}

export const makeTransactionSignError = (input: {
  readonly batchId: string;
  readonly network: Network;
  readonly reason: TransactionSignFailureReason;
  readonly transactionId: TransactionWorkflowTransactionId | null;
  readonly workflowId: TransactionWorkflowId;
}): TransactionSignError =>
  new TransactionSignError({
    ...input,
    message: transactionSignFailureMessage(input.reason),
  });

export const getTransactionSignCustomMessage = (
  error: TransactionSignError
): string | null => {
  if (error.reason._tag !== "WalletOperationFailed") {
    return null;
  }

  const walletError = error.reason.cause;
  if (walletError._tag === "WalletBroadcastError") {
    return walletError.customMessage;
  }
  if (
    walletError._tag === "WalletSigningError" &&
    walletError.cause instanceof ExternalProviderError
  ) {
    return walletError.cause.customMessage;
  }
  return null;
};

/**
 * What is known of a submission that failed. `NotSent`: nothing reached the
 * network. `Unknown`: it may have, such as when the response was lost or the
 * wallet broadcast it before the API recorded it. `Expired`: that is still
 * unknown, and its payload can no longer land. `Ended`: the API ended the
 * transaction, so nothing can be submitted for it again. `NotRegistered`:
 * Yield did not acknowledge an External Request the host accepted.
 */
export type TransactionSubmissionOutcome =
  | "Ended"
  | "Expired"
  | "NotRegistered"
  | "NotSent"
  | "Unknown";

export class TransactionSubmissionError extends Data.TaggedError(
  "TransactionSubmissionError"
)<
  WorkflowErrorFields & {
    readonly outcome: TransactionSubmissionOutcome;
    /** Why the API ended the transaction, when it says. */
    readonly reason: string | null;
    /** The API refused the signed payload itself: only a new one can pass. */
    readonly refused: boolean;
  }
> {}

/** The host ended the External Request: the action ends with it. */
export class TransactionExternalRequestError extends Data.TaggedError(
  "TransactionExternalRequestError"
)<WorkflowErrorFields & { readonly outcome: UnsuccessfulExternalStatus }> {}

/**
 * The transaction did not confirm. `Failed`: the API says it failed, for good.
 * `Unconfirmed`: its outcome could not be learned, such as when polling ran
 * out or the status could not be read.
 *
 * Retrying signs a Direct Transaction again after the others. `Reverted`: it
 * failed on chain. `Dropped`: the network lost it, or the user replaced it in
 * the wallet. `ApprovedTooLittle`: it confirmed, but the user lowered the
 * amount in the wallet, so what follows it cannot succeed.
 */
export type TransactionConfirmationOutcome =
  | "ApprovedTooLittle"
  | "Dropped"
  | "Failed"
  | "Reverted"
  | "Unconfirmed";

export class TransactionConfirmationError extends Data.TaggedError(
  "TransactionConfirmationError"
)<
  WorkflowErrorFields & {
    readonly network: Network;
    readonly outcome: TransactionConfirmationOutcome;
    /** Why it failed as the API reports it, such as a revert reason. */
    readonly reason: string | null;
  }
> {}

export class TransactionAdvanceError extends Data.TaggedError(
  "TransactionAdvanceError"
)<WorkflowErrorFields> {}

export class TransactionWorkflowInvariantError extends Data.TaggedError(
  "TransactionWorkflowInvariantError"
)<{
  readonly message: string;
  readonly workflowId: TransactionWorkflowId;
}> {}

export type TransactionWorkflowError =
  | TransactionPrepareError
  | TransactionSignError
  | TransactionSubmissionError
  | TransactionConfirmationError
  | TransactionExternalRequestError
  | TransactionAdvanceError;

export type TransactionPhaseStatus = "idle" | "active" | "failed" | "done";

/** One transaction's progress through its sign, broadcast and confirm phases. */
export type TransactionPhaseProgress = Readonly<{
  sign: TransactionPhaseStatus;
  broadcast: TransactionPhaseStatus;
  confirm: TransactionPhaseStatus;
}>;
