import type { DateTime } from "effect";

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
import type {
  WalletTransactionResult,
  YieldActionMeta,
} from "../../wallet/wallet-transactions.ts";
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

/** A transaction as it went out; the workflow logs them in send order. */
export type TransactionWorkflowSubmission = {
  readonly hash: TransactionHash | null;
  readonly link: string | null;
  readonly signedPayload: SignedTransactionPayload | WalletSignature | null;
  readonly source: TransactionWorkflowSource;
};

/**
 * What the wallet returned: a broadcast hash, a signed payload, a signature,
 * or the ID of an External Request the host accepted.
 */
export type WalletAnswer =
  | WalletTransactionResult
  | { readonly broadcasted: false; readonly signedTx: WalletSignature };

/** How far one transaction got. */
export type TransactionWorkflowTransactionState =
  /** The wallet returned nothing that is kept. */
  | { readonly _tag: "Unsigned" }
  /**
   * The wallet was asked for it and has not answered, or `proposed` it to a
   * Safe whose owners have yet to approve it: it may still be sent.
   */
  | { readonly _tag: "Asked"; readonly proposed: boolean }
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
      readonly submitted: false;
    }
  /**
   * It is on its way and nothing is left to submit, only to confirm. The hash
   * is null when the API that took its payload gave none.
   */
  | {
      readonly _tag: "Broadcast";
      readonly hash: TransactionHash | null;
      readonly link: string | null;
      readonly submitted: true;
    }
  | {
      readonly _tag: "Confirmed";
      readonly hash: TransactionHash | null;
      readonly link: string | null;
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
    case "Asked":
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

export type TransactionWorkflowBatch = {
  readonly currentStep: number;
  readonly id: string;
  readonly totalSteps: number;
  readonly transactions: ReadonlyArray<TransactionWorkflowTransaction>;
};

/** What this device's clock says of the age of a Yield action's payloads. */
export type PayloadDates = Readonly<{
  /** When the action was previewed; null when this device did not. */
  readonly previewedAt: DateTime.Utc | null;
  /** When Yield last checked the current step's blockhash; null if it never did. */
  readonly verifiedAt: DateTime.Utc | null;
}>;

export type TransactionWorkflowDomainContext =
  | (PayloadDates & {
      readonly _tag: "Yield";
      /** Null only while a confidential workflow prepares its action. */
      readonly actionMeta: YieldActionMeta | null;
      readonly yieldId: YieldAction["yieldId"];
    })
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

/** Whether nothing can be submitted, or learned of a submission, anymore. */
export const isSubmissionOver = ({
  outcome,
}: TransactionSubmissionError): boolean =>
  outcome === "Ended" || outcome === "Expired";

/** Whether the wallet may have sent the current transaction without saying. */
export const isWalletOutcomeUnknown = (
  state: TransactionWorkflowState
): boolean =>
  state._tag === "SignFailed" &&
  state.error.reason._tag === "WalletOutcomeUnknown";

/**
 * Whether ending the workflow now abandons work already under way: a wallet
 * request, a Safe's proposal or a broadcast in flight, or a transaction
 * signed, sent, or done. Nothing is lost by leaving once a first signature
 * failed, nor once Yield holds the External Request the host awaits approvals
 * for: it resumes from Activity. Until Yield acknowledges it, Submitting keeps
 * the guard.
 */
export const isTransactionWorkflowLeaveGuarded = (
  state: TransactionWorkflowState
): boolean => {
  // As for a submission that is over, nothing is left to wait for.
  if (isWalletOutcomeUnknown(state)) return false;
  switch (state._tag) {
    case "Disabled":
    case "Completed":
    case "AwaitingExternal":
    case "ExternalEnded":
      return false;
    // Nothing is left to wait for once the transaction ended.
    case "SubmissionFailed":
      return !isSubmissionOver(state.error);
    case "ConfirmationFailed":
      return state.error.outcome !== "Failed";
    case "Signing":
    case "Submitting":
    case "Confirming":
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
          (transaction) =>
            transaction.state._tag === "Asked" ||
            transaction.state._tag === "Broadcast" ||
            isTransactionDone(transaction)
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
