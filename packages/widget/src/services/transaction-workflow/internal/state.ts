import type { DirectTransaction } from "../../../domain/action/direct-transaction.ts";
import type { Action as BorrowAction } from "../../../domain/borrow/action.ts";
import type { Transaction as BorrowTransaction } from "../../../domain/borrow/transaction.ts";
import type {
  ActionTransaction,
  YieldAction,
} from "../../../domain/earn/action-models.ts";
import type {
  ExternalRequestId,
  SignedTransactionPayload,
  TransactionHash,
  WalletSignature,
} from "../../../domain/identity/identifiers.ts";
import type { ExternalProgress } from "../../external-requests/external-requests.ts";
import type { YieldActionMeta } from "../../wallet/wallet-transactions.ts";
import type {
  TransactionAdvanceError,
  TransactionConfirmationError,
  TransactionExternalRequestError,
  TransactionPrepareError,
  TransactionSignError,
  TransactionSubmissionError,
} from "../transaction-workflow-model.ts";

export type TransactionWorkflowSource =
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

/**
 * The External Request a host wallet accepted for a Yield transaction in
 * place of a hash: its ID, whether Yield acknowledged it, and the progress
 * the host last reported. Nothing is signed for the transaction again.
 */
type TransactionWorkflowExternalRequest = {
  readonly id: ExternalRequestId;
  readonly progress: ExternalProgress | null;
  readonly registered: boolean;
};

export type TransactionWorkflowTransactionMeta =
  TransactionWorkflowSignedMeta & {
    readonly confirmationError: TransactionConfirmationError | null;
    readonly done: boolean;
    /** Null unless the host accepted an External Request for it. */
    readonly external: TransactionWorkflowExternalRequest | null;
    readonly signError: TransactionSignError | null;
    readonly submissionIndex: number | null;
    readonly url: string | null;
  };

export type TransactionWorkflowTransaction = {
  readonly meta: TransactionWorkflowTransactionMeta;
  readonly source: TransactionWorkflowSource;
};

export type TransactionWorkflowTransactionFor<
  Kind extends TransactionWorkflowSource["_tag"],
> = Omit<TransactionWorkflowTransaction, "source"> & {
  readonly source: Extract<TransactionWorkflowSource, { readonly _tag: Kind }>;
};

export type TransactionWorkflowBatch = {
  readonly currentStep: number;
  readonly id: string;
  readonly totalSteps: number;
  readonly transactions: ReadonlyArray<TransactionWorkflowTransaction>;
};

export type TransactionWorkflowDomainContext =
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
export type TransactionWorkflowPreparation = Readonly<{
  readonly done: boolean;
  readonly step: "decrypt" | "encrypt";
}>;

/**
 * The finalize of a confidential instant exit's unwrap: it decrypts the
 * request once the unwrap confirms. Its action's transactions follow the
 * `position` transactions held when it began.
 */
export type TransactionWorkflowFinalize = Readonly<{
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
        findTransaction(
          state.context,
          ({ meta }) => meta.done || meta.broadcasted === true
        ) !== undefined
      );
  }
};

/** Find the earliest matching transaction without copying the workflow's batches. */
export const findTransaction = (
  context: TransactionWorkflowContext,
  predicate: (transaction: TransactionWorkflowTransaction) => boolean
) => {
  for (const batch of context.batches) {
    const found = batch.transactions.find(predicate);
    if (found) return found;
  }
  return undefined;
};
