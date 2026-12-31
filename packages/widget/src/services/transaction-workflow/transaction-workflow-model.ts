import type BigNumber from "bignumber.js";
import { Data, Match, Ref, type Schema } from "effect";

import type { DirectTransaction } from "../../domain/action/direct-transaction";
import type { Action as BorrowAction } from "../../domain/borrow/action";
import type { Transaction as BorrowTransaction } from "../../domain/borrow/transaction";
import type {
  ActionTransaction,
  YieldAction,
} from "../../domain/earn/action-models";
import type { ConfidentialChainId } from "../../domain/earn/confidential";
import type { ConfidentialPreparation } from "../../domain/earn/confidential-vault";
import type { UnsuccessfulExternalStatus } from "../../domain/earn/external-request";
import { toRepresentationNumber } from "../../domain/finance/exact";
import type {
  ExternalRequestId,
  SignedTransactionPayload,
  TransactionHash,
  TransactionWorkflowId,
  WalletSignature,
} from "../../domain/identity/identifiers";
import type { Network } from "../../domain/network/network";
import { WalletScopeKey } from "../../domain/wallet/wallet-scope";
import type { EvmRpcError } from "../evm-rpc/evm-rpc";
import type { ExternalProgress } from "../external-requests/external-requests";
import { ExternalProviderError } from "../wallet/external-provider";
import type {
  WalletBroadcastError,
  WalletCapabilityUnavailableError,
  WalletDecodeError,
  WalletRequestCancelledError,
  WalletRuntimeInvariantError,
  WalletSigningError,
} from "../wallet/wallet-errors";
import type { YieldActionMeta } from "../wallet/wallet-transactions";

export type DirectTransactionRecord = Readonly<{
  readonly _tag: "Confirmed" | "Sent";
  readonly hash: TransactionHash;
  /** What was sent, so a later confirm can resume it without planning again. */
  readonly transaction: DirectTransaction;
}>;

/**
 * The Direct transactions a Flow Session already broadcast. It outlives each
 * workflow, so confirming again resumes them instead of signing them again.
 */
export type DirectTransactionLedger = Ref.Ref<
  ReadonlyMap<DirectTransaction["id"], DirectTransactionRecord>
>;

export const makeDirectTransactionLedger = (): DirectTransactionLedger =>
  Ref.makeUnsafe<ReadonlyMap<DirectTransaction["id"], DirectTransactionRecord>>(
    new Map()
  );

type YieldTransactionWorkflowInputFields = {
  readonly actionMeta: YieldActionMeta;
  /** An action resumed from Activity, even if no prior step is in the list. */
  readonly continuation?: boolean;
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
      transactions: [...input.transactions],
      walletScope: new WalletScopeKey(input.walletScope),
      yieldId: input.yieldId,
    });
  }
}

export type YieldTransactionWorkflowProviderDetail = {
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
  providersDetails,
  walletScope,
}: YieldActionFacts & {
  readonly action: YieldAction;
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
  /** False when the request itself is invalid, so retrying cannot help. */
  readonly retryable: boolean;
  readonly workflowId: TransactionWorkflowId;
}> {}

type TransactionWorkflowSource =
  | {
      readonly _tag: "Yield";
      readonly transaction: ActionTransaction;
    }
  | {
      readonly _tag: "Direct";
      readonly transaction: DirectTransaction;
    }
  | {
      readonly _tag: "Borrow";
      readonly transaction: BorrowTransaction;
    };

/** A transaction's id, branded by the source it came from. */
type TransactionWorkflowTransactionId =
  TransactionWorkflowSource["transaction"]["id"];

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
  /** A Direct transaction's gas or fees could not be estimated. */
  | { readonly _tag: "EstimateFailed"; readonly cause: EvmRpcError }
  /** The user declined in the wallet; nothing was signed or sent. */
  | {
      readonly _tag: "WalletRequestCancelled";
      readonly operation: "message" | "transaction" | "typed-data";
    }
  | {
      readonly _tag: "WalletOperationFailed";
      readonly cause: TransactionSignWalletOperationCause;
      readonly operation: "message" | "transaction" | "typed-data";
    }
  /**
   * The action an External Request executed could not be read again before
   * its next step is signed; retrying reads it again, never signs unread.
   */
  | { readonly _tag: "NextStepUnavailable"; readonly cause: unknown }
  /**
   * The action an External Request executed no longer offers this step to
   * sign, or offers a changed payload: only a fresh Review can replace it.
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
    EstimateFailed: () => "The transaction could not be estimated.",
    WalletRequestCancelled: () => "The request was cancelled in the wallet.",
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

export class TransactionSubmissionError extends Data.TaggedError(
  "TransactionSubmissionError"
)<
  WorkflowErrorFields & {
    readonly broadcasted: boolean;
    /** Yield did not acknowledge an External Request the host accepted. */
    readonly external: boolean;
  }
> {}

/** The host ended the External Request: the action ends with it. */
export class TransactionExternalRequestError extends Data.TaggedError(
  "TransactionExternalRequestError"
)<WorkflowErrorFields & { readonly outcome: UnsuccessfulExternalStatus }> {}

/**
 * The transaction did not confirm. `Failed`: the chain or the API says it
 * failed. `Dropped`: the network dropped it unspent, so retrying signs it
 * again. `Unconfirmed`: its outcome could not be learned, such as when
 * polling ran out or the status could not be read.
 */
export type TransactionConfirmationOutcome =
  | "Dropped"
  | "Failed"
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

/** A transaction as it went out; the workflow logs them in send order. */
export type TransactionWorkflowSubmission = {
  readonly hash: TransactionHash | null;
  readonly link: string | null;
  readonly signedPayload: SignedTransactionPayload | WalletSignature | null;
  readonly source: TransactionWorkflowSource;
};

/**
 * How far one transaction got. `sent` tells whether it is known to have
 * reached the network: its hash, its status or its host says so. An API that
 * took what the wallet signed and gave no hash does not.
 */
export type TransactionWorkflowTransactionState =
  /** The wallet returned nothing that is kept. */
  | { readonly _tag: "Unsigned" }
  /**
   * The wallet signed without broadcasting: an API, or for a Direct
   * Transaction a node, still has to receive the payload or signature.
   */
  | {
      readonly _tag: "Signed";
      readonly payload: SignedTransactionPayload | WalletSignature;
    }
  /**
   * The host accepted an External Transaction Request, so nothing is signed
   * for it again. It is `registered` once Yield acknowledged its ID.
   */
  | {
      readonly _tag: "HostHeld";
      readonly id: ExternalRequestId;
      /** What the host last reported. */
      readonly progress: ExternalProgress | null;
      readonly registered: boolean;
    }
  /**
   * The wallet broadcast it and Submit has yet to succeed. Its hash is a Held
   * Hash if the workflow ends now, except a Direct Transaction's, which the
   * Direct Transaction Ledger already holds.
   */
  | {
      readonly _tag: "Broadcast";
      readonly hash: TransactionHash;
      readonly link: null;
      readonly sent: true;
      readonly submitted: false;
    }
  /**
   * Nothing is left to submit, only to confirm. The hash is null when the API
   * gave none.
   */
  | {
      readonly _tag: "Broadcast";
      readonly hash: TransactionHash | null;
      readonly link: string | null;
      readonly sent: boolean;
      readonly submitted: true;
    }
  | {
      readonly _tag: "Confirmed";
      readonly hash: TransactionHash | null;
      readonly link: string | null;
      readonly sent: boolean;
    }
  /** Nothing needs it, so it was never sent. */
  | { readonly _tag: "Skipped" };

export type TransactionWorkflowTransaction = {
  readonly source: TransactionWorkflowSource;
  readonly state: TransactionWorkflowTransactionState;
};

/** Whether nothing is left to run for the transaction. */
export const isTransactionDone = ({
  state,
}: TransactionWorkflowTransaction): boolean => {
  switch (state._tag) {
    case "Confirmed":
    case "Skipped":
      return true;
    case "Unsigned":
    case "Signed":
    case "HostHeld":
    case "Broadcast":
      return false;
  }
};

export type TransactionWorkflowTransactionFor<
  Kind extends TransactionWorkflowSource["_tag"],
> = Omit<TransactionWorkflowTransaction, "source"> & {
  readonly source: Extract<TransactionWorkflowSource, { readonly _tag: Kind }>;
};

type TransactionWorkflowBatch = {
  readonly currentStep: number;
  readonly id: string;
  readonly totalSteps: number;
  readonly transactions: ReadonlyArray<TransactionWorkflowTransaction>;
};

type TransactionWorkflowDomainContext =
  | {
      readonly _tag: "Yield";
      /** Null only while a confidential workflow prepares its action. */
      readonly actionMeta: YieldActionMeta | null;
      readonly yieldId: YieldAction["yieldId"];
    }
  | {
      readonly _tag: "Borrow";
      readonly action: BorrowAction;
    };

/** The step a confidential workflow runs to create its action. */
type TransactionWorkflowPreparation = Readonly<{
  readonly done: boolean;
  readonly step: "decrypt" | "encrypt";
}>;

/**
 * The finalize of a confidential instant exit's unwrap: it decrypts the
 * request once the unwrap confirms. Its action's transactions follow the
 * `position` transactions held when it began.
 */
type TransactionWorkflowFinalize = Readonly<{
  readonly done: boolean;
  readonly position: number;
}>;

export type TransactionWorkflowContext = {
  readonly batches: ReadonlyArray<TransactionWorkflowBatch>;
  readonly currentBatchIndex: number | null;
  readonly currentTransactionIndex: number | null;
  readonly domain: TransactionWorkflowDomainContext;
  readonly finalize: TransactionWorkflowFinalize | null;
  readonly preparation: TransactionWorkflowPreparation | null;
  readonly submissions: ReadonlyArray<TransactionWorkflowSubmission>;
};

/** An instant exit's finalize has begun but not yet prepared its action. */
export const isFinalizePending = (context: TransactionWorkflowContext) =>
  context.finalize !== null && !context.finalize.done;

type WorkflowState<Tag extends string> = {
  readonly _tag: Tag;
  readonly context: TransactionWorkflowContext;
};

export type TransactionWorkflowState =
  | WorkflowState<"Disabled">
  | WorkflowState<"Preparing">
  | (WorkflowState<"PrepareFailed"> & {
      readonly error: TransactionPrepareError;
    })
  | WorkflowState<"Signing">
  | (WorkflowState<"SignFailed"> & { readonly error: TransactionSignError })
  | WorkflowState<"Submitting">
  | (WorkflowState<"SubmissionFailed"> & {
      readonly error: TransactionSubmissionError;
    })
  /** The host holds the registered External Request until it broadcasts. */
  | WorkflowState<"AwaitingExternal">
  /** The host ended the External Request without a broadcast. */
  | (WorkflowState<"ExternalEnded"> & {
      readonly error: TransactionExternalRequestError;
    })
  | WorkflowState<"Confirming">
  | (WorkflowState<"ConfirmationFailed"> & {
      readonly error: TransactionConfirmationError;
    })
  | WorkflowState<"Advancing">
  | (WorkflowState<"AdvanceFailed"> & {
      readonly error: TransactionAdvanceError;
    })
  | WorkflowState<"Completed">;

export type TransactionWorkflowCommand = { readonly _tag: "Retry" };

export const getCurrentTransactionWorkflowBatch = (
  context: TransactionWorkflowContext
): TransactionWorkflowBatch | null =>
  context.currentBatchIndex === null
    ? null
    : (context.batches[context.currentBatchIndex] ?? null);

export const getCurrentTransactionWorkflowTransaction = (
  context: TransactionWorkflowContext
): TransactionWorkflowTransaction | null => {
  const batch = getCurrentTransactionWorkflowBatch(context);

  return batch && context.currentTransactionIndex !== null
    ? (batch.transactions[context.currentTransactionIndex] ?? null)
    : null;
};

export const flattenTransactionWorkflowTransactions = (
  context: TransactionWorkflowContext
): ReadonlyArray<TransactionWorkflowTransaction> =>
  context.batches.flatMap((batch) => batch.transactions);

/** The explorer link a Yield transaction was created with. */
export const createdLink = (source: TransactionWorkflowSource): string | null =>
  source._tag === "Yield" ? (source.transaction.explorerUrl ?? null) : null;

/**
 * Whether ending the workflow now abandons work already under way: a wallet
 * request or broadcast in flight, or a transaction signed, sent, or done.
 * Nothing is lost by leaving before the first signature, nor once Yield
 * holds the External Request the host awaits approvals for: it resumes from
 * Activity. Until Yield acknowledges it, Submitting keeps the guard.
 */
export const isTransactionWorkflowLeaveGuarded = (
  state: TransactionWorkflowState
): boolean => {
  switch (state._tag) {
    case "Disabled":
    case "Completed":
    case "AwaitingExternal":
    case "ExternalEnded":
      return false;
    case "Signing":
    case "Submitting":
    case "SubmissionFailed":
    case "Confirming":
    case "ConfirmationFailed":
    case "Advancing":
    case "AdvanceFailed":
      return true;
    case "Preparing":
    case "PrepareFailed":
    case "SignFailed":
      return (
        state.context.submissions.length > 0 ||
        flattenTransactionWorkflowTransactions(state.context).some(
          (transaction) =>
            transaction.state._tag === "Broadcast" ||
            isTransactionDone(transaction)
        )
      );
  }
};

/** Whether Retry can go on from here; some failures only a fresh Review replaces. */
export const isTransactionWorkflowRetryable = (
  state: TransactionWorkflowState
): boolean => {
  switch (state._tag) {
    case "PrepareFailed":
      return state.error.retryable;
    case "SignFailed":
      return (
        state.error.reason._tag !== "NextStepInvalid" &&
        state.error.reason._tag !== "NextStepExpired"
      );
    case "SubmissionFailed":
    case "ConfirmationFailed":
    case "AdvanceFailed":
      return true;
    case "Disabled":
    case "Preparing":
    case "Signing":
    case "Submitting":
    case "AwaitingExternal":
    // The action ended with the request: a new attempt is a new action.
    case "ExternalEnded":
    case "Confirming":
    case "Advancing":
    case "Completed":
      return false;
  }
};

export type TransactionPhaseStatus = "idle" | "active" | "failed" | "done";

/** One transaction's progress through its sign, broadcast and confirm phases. */
export type TransactionPhaseProgress = Readonly<{
  sign: TransactionPhaseStatus;
  broadcast: TransactionPhaseStatus;
  confirm: TransactionPhaseStatus;
}>;

export type TransactionStepProgress = Readonly<{
  /** The workflow is Disabled: nothing will run, unlike a transaction waiting to sign. */
  disabled: boolean;
  phases: TransactionPhaseProgress;
}>;

const toPhaseProgress = (
  sign: TransactionPhaseStatus,
  broadcast: TransactionPhaseStatus,
  confirm: TransactionPhaseStatus
): TransactionPhaseProgress => ({ broadcast, confirm, sign });

const notStarted = toPhaseProgress("idle", "idle", "idle");
const finished = toPhaseProgress("done", "done", "done");

const getCurrentTransactionPhases = (
  tag: TransactionWorkflowState["_tag"]
): TransactionPhaseProgress => {
  switch (tag) {
    case "Disabled":
    case "Preparing":
    case "PrepareFailed":
      return notStarted;
    case "Signing":
      return toPhaseProgress("active", "idle", "idle");
    case "SignFailed":
      return toPhaseProgress("failed", "idle", "idle");
    case "Submitting":
      return toPhaseProgress("done", "active", "idle");
    case "SubmissionFailed":
      return toPhaseProgress("done", "failed", "idle");
    // Signed in the host; it broadcasts once its approvals are in.
    case "AwaitingExternal":
      return toPhaseProgress("done", "active", "idle");
    case "ExternalEnded":
      return toPhaseProgress("done", "failed", "idle");
    case "Confirming":
    case "Advancing":
      return toPhaseProgress("done", "done", "active");
    case "ConfirmationFailed":
    case "AdvanceFailed":
      return toPhaseProgress("done", "done", "failed");
    case "Completed":
      return finished;
  }
};

export const getTransactionStepProgress = (
  state: TransactionWorkflowState,
  transaction: TransactionWorkflowTransaction
): TransactionStepProgress => {
  const disabled = state._tag === "Disabled";
  if (isTransactionDone(transaction)) return { disabled, phases: finished };

  const current = getCurrentTransactionWorkflowTransaction(state.context);
  return {
    disabled,
    phases:
      current?.source.transaction.id === transaction.source.transaction.id
        ? getCurrentTransactionPhases(state._tag)
        : notStarted,
  };
};

/** A workflow transaction as Steps and Complete read it, whatever its flow. */
export type TransactionWorkflowTransactionView = Readonly<{
  done: boolean;
  explorerUrl: string | null;
  /**
   * The External Request the host holds until it broadcasts: whether Yield
   * recorded it yet, and the host's latest progress. Null once broadcast.
   */
  external: Readonly<{
    progress: ExternalProgress | null;
    registered: boolean;
  }> | null;
  hash: TransactionHash | null;
  progress: TransactionStepProgress;
  /**
   * It went out: being submitted, sent, or with the host as an External
   * Request. A request the host ended without a broadcast did not.
   */
  sent: boolean;
  /** The host holds it as an External Request, or broadcast it from one. */
  sentByHost: boolean;
  source: TransactionWorkflowSource;
}>;

/** What a transaction's own state shows of it. */
const projectTransactionState = (
  { source, state }: TransactionWorkflowTransaction,
  sending: boolean,
  ended: boolean
): Pick<
  TransactionWorkflowTransactionView,
  "explorerUrl" | "external" | "hash" | "sent" | "sentByHost"
> => {
  const explorerUrl = createdLink(source);
  // A settled request leaves its record on the source.
  const sentByHost =
    source._tag === "Yield" &&
    source.transaction.external?._tag === "Broadcast";
  switch (state._tag) {
    case "Unsigned":
    case "Signed":
      return {
        explorerUrl,
        external: null,
        hash: null,
        sent: sending,
        sentByHost,
      };
    case "HostHeld": {
      const { progress, registered } = state;
      return {
        explorerUrl,
        external: ended ? null : { progress, registered },
        hash: null,
        sent: !ended,
        sentByHost: !ended,
      };
    }
    case "Broadcast":
      return {
        explorerUrl: explorerUrl ?? state.link,
        external: null,
        hash: state.hash,
        sent: state.sent,
        sentByHost,
      };
    case "Confirmed":
      return {
        explorerUrl: state.link,
        external: null,
        hash: state.hash,
        sent: state.sent,
        sentByHost,
      };
    case "Skipped":
      return {
        explorerUrl,
        external: null,
        hash: null,
        sent: false,
        sentByHost: false,
      };
  }
};

/** Every transaction of the workflow, in order, with its reference and progress. */
export const projectTransactionWorkflowTransactions = (
  state: TransactionWorkflowState
): ReadonlyArray<TransactionWorkflowTransactionView> =>
  flattenTransactionWorkflowTransactions(state.context).map((transaction) => {
    const progress = getTransactionStepProgress(state, transaction);
    return {
      done: isTransactionDone(transaction),
      progress,
      source: transaction.source,
      ...projectTransactionState(
        transaction,
        progress.phases.broadcast === "active",
        state._tag === "ExternalEnded"
      ),
    };
  });

/** Whether any transaction went to the network; what is sent cannot be called back. */
export const isTransactionWorkflowSent = (
  transactions: ReadonlyArray<Pick<TransactionWorkflowTransactionView, "sent">>
) => transactions.some(({ sent }) => sent);
