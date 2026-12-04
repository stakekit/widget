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
import { toRepresentationNumber } from "../../domain/finance/exact";
import type {
  SignedTransactionPayload,
  TransactionHash,
  TransactionWorkflowId,
  WalletSignature,
} from "../../domain/identity/identifiers";
import type { Network } from "../../domain/network/network";
import { WalletScopeKey } from "../../domain/wallet/wallet-scope";
import type { EvmRpcError } from "../evm-rpc/evm-rpc";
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

export type DirectTransactionOutcome = Readonly<{
  readonly _tag: "Confirmed" | "Sent";
  readonly hash: TransactionHash;
  /** What was sent, so a later confirm can resume it without planning again. */
  readonly transaction: DirectTransaction;
}>;

/**
 * The Direct transactions a Flow Session already broadcast. It outlives each
 * workflow, so confirming again resumes them instead of signing them again.
 */
export type DirectTransactionRecord = Ref.Ref<
  ReadonlyMap<DirectTransaction["id"], DirectTransactionOutcome>
>;

export const makeDirectTransactionRecord = (): DirectTransactionRecord =>
  Ref.makeUnsafe<
    ReadonlyMap<DirectTransaction["id"], DirectTransactionOutcome>
  >(new Map());

type YieldTransactionWorkflowInputFields = {
  readonly actionMeta: YieldActionMeta;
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
  readonly record: DirectTransactionRecord;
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
      record: input.record,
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
  /**
   * Ledger Live cannot sign the transaction as the API built it; signing it
   * again gives the same answer.
   */
  | { readonly _tag: "LedgerLiveUnsupportedTransaction" }
  /** The Ledger's `app` needs blind signing turned on to sign this. */
  | { readonly _tag: "BlindSigningDisabled"; readonly app: string }
  /** The user declined in the wallet; nothing was signed or sent. */
  | {
      readonly _tag: "WalletRequestCancelled";
      readonly operation: "message" | "transaction" | "typed-data";
    }
  | {
      readonly _tag: "WalletOperationFailed";
      readonly cause: TransactionSignWalletOperationCause;
      readonly operation: "message" | "transaction" | "typed-data";
    };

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
    LedgerLiveUnsupportedTransaction: () =>
      "Ledger Live cannot sign this transaction.",
    BlindSigningDisabled: ({ app }) =>
      `Blind signing is disabled in the ${app} app on the Ledger.`,
    WalletRequestCancelled: () => "The request was cancelled in the wallet.",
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
  /** False when signing again gives the same answer, so retrying cannot help. */
  readonly retryable: boolean;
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
    retryable: input.reason._tag !== "LedgerLiveUnsupportedTransaction",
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
)<WorkflowErrorFields & { readonly broadcasted: boolean }> {}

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
  | TransactionAdvanceError;

export type TransactionWorkflowSubmission = {
  readonly batchId: string;
  readonly hash: TransactionHash | null;
  readonly link: string | null;
  readonly signedPayload: SignedTransactionPayload | WalletSignature | null;
  readonly source: TransactionWorkflowSource;
  readonly status: string | null;
  readonly transactionId: TransactionWorkflowTransactionId;
};

/**
 * What the wallet returned. A broadcast transaction holds its hash, or none
 * when only its API status says it was broadcast; a signed one holds the
 * payload, or for a message or typed data the signature, an API submits.
 */
type TransactionWorkflowSignedMeta =
  | { readonly broadcasted: null; readonly signedTx: null }
  | { readonly broadcasted: true; readonly signedTx: TransactionHash | null }
  | {
      readonly broadcasted: false;
      readonly signedTx: SignedTransactionPayload | WalletSignature;
    };

type TransactionWorkflowTransactionMeta = TransactionWorkflowSignedMeta & {
  readonly confirmationError: TransactionConfirmationError | null;
  readonly done: boolean;
  readonly signError: TransactionSignError | null;
  readonly submissionIndex: number | null;
  readonly url: string | null;
};

type TransactionWorkflowTransaction = {
  readonly meta: TransactionWorkflowTransactionMeta;
  readonly source: TransactionWorkflowSource;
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

/** Where a sent transaction is found, each part once it is known. */
type TransactionWorkflowTransactionReference = Readonly<{
  explorerUrl: string | null;
  hash: TransactionHash | null;
}>;

/**
 * A transaction's hash and block explorer link: its submission's, or the
 * hash the wallet returned when it broadcast the transaction itself.
 */
export const getTransactionWorkflowTransactionReference = (
  context: TransactionWorkflowContext,
  { meta }: TransactionWorkflowTransaction
): TransactionWorkflowTransactionReference => {
  const submission =
    meta.submissionIndex === null
      ? undefined
      : context.submissions[meta.submissionIndex];

  return {
    explorerUrl: meta.url ?? submission?.link ?? null,
    hash:
      submission?.hash ?? (meta.broadcasted === true ? meta.signedTx : null),
  };
};

/**
 * Whether ending the workflow now abandons work already under way: a wallet
 * request or broadcast in flight, or a transaction signed, sent, or done.
 * Nothing is lost by leaving before the first signature.
 */
export const isTransactionWorkflowLeaveGuarded = (
  state: TransactionWorkflowState
): boolean => {
  switch (state._tag) {
    case "Disabled":
    case "Completed":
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
          ({ meta }) => meta.done || meta.broadcasted === true
        )
      );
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
  if (transaction.meta.done) return { disabled, phases: finished };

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
export type TransactionWorkflowTransactionView =
  TransactionWorkflowTransactionReference &
    Readonly<{
      done: boolean;
      progress: TransactionStepProgress;
      /**
       * The transaction went to the network: being sent, sent with its hash,
       * or one the API reports broadcast though no hash was recorded here.
       */
      sent: boolean;
      source: TransactionWorkflowSource;
    }>;

/** Every transaction of the workflow, in order, with its reference and progress. */
export const projectTransactionWorkflowTransactions = (
  state: TransactionWorkflowState
): ReadonlyArray<TransactionWorkflowTransactionView> =>
  flattenTransactionWorkflowTransactions(state.context).map((transaction) => {
    const reference = getTransactionWorkflowTransactionReference(
      state.context,
      transaction
    );
    const progress = getTransactionStepProgress(state, transaction);
    return {
      ...reference,
      done: transaction.meta.done,
      progress,
      sent:
        reference.hash !== null ||
        transaction.meta.broadcasted === true ||
        progress.phases.broadcast === "active",
      source: transaction.source,
    };
  });

/** Whether any transaction went to the network; what is sent cannot be called back. */
export const isTransactionWorkflowSent = (
  transactions: ReadonlyArray<Pick<TransactionWorkflowTransactionView, "sent">>
) => transactions.some(({ sent }) => sent);
