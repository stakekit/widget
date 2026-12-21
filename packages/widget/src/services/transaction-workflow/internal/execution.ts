import type { TransactionExecution } from "../transaction-execution.ts";
import {
  getTransactionSignCustomMessage,
  type TransactionPhaseProgress,
  type TransactionPhaseStatus,
  type TransactionWorkflowError,
} from "../transaction-workflow-model.ts";
import { getNextTransactionWorkflowStage } from "./model.ts";
import {
  getCurrentTransactionWorkflowTransaction,
  isTransactionWorkflowLeaveGuarded,
  type TransactionWorkflowContext,
  type TransactionWorkflowState,
  type TransactionWorkflowTransaction,
} from "./state.ts";

/** The parts of a failure a flow can explain, never the underlying payload. */
export const projectTransactionFailure = (
  error: TransactionWorkflowError
): NonNullable<TransactionExecution["failure"]> => {
  switch (error._tag) {
    case "TransactionPrepareError":
      return error.retryable
        ? { _tag: "PreparationFailed" }
        : { _tag: "PreparationRejected" };
    case "TransactionAdvanceError":
      return { _tag: "AdvanceFailed" };
    case "TransactionSubmissionError":
      return error.external ? { _tag: "NotRegistered" } : { _tag: "NotSent" };
    case "TransactionExternalRequestError":
      return { _tag: "ExternalRequestEnded", outcome: error.outcome };
    case "TransactionConfirmationError":
      return {
        _tag: "ConfirmationFailed",
        outcome: error.outcome,
        reason: error.reason,
      };
    case "TransactionSignError": {
      const { reason } = error;
      switch (reason._tag) {
        case "WalletRequestCancelled":
          return { _tag: "Cancelled" };
        case "WalletOperationFailed":
          return reason.cause._tag === "WalletRequestCancelledError"
            ? { _tag: "Cancelled" }
            : {
                _tag: "WalletFailed",
                detail: getTransactionSignCustomMessage(error),
              };
        case "WalletUnavailable":
          return { _tag: "WalletUnavailable", detail: reason.detail };
        case "EstimateFailed":
          return { _tag: "EstimateFailed" };
        case "NextStepUnavailable":
          return { _tag: "NextStepUnavailable" };
        case "NextStepInvalid":
          return { _tag: "NextStepInvalid" };
        case "NextStepExpired":
          return { _tag: "NextStepExpired" };
        case "MissingBorrowMeta":
        case "UnsupportedBorrowSigningFormat":
        case "DecodeFailed":
        case "MissingUnsignedPayload":
          return { _tag: "Unsignable" };
      }
    }
  }
};

const progress = (
  sign: TransactionPhaseStatus,
  broadcast: TransactionPhaseStatus,
  confirm: TransactionPhaseStatus
): TransactionPhaseProgress => ({ sign, broadcast, confirm });

const idle = progress("idle", "idle", "idle");
const done = progress("done", "done", "done");
const confirming = progress("done", "done", "active");
const confirmationFailed = progress("done", "done", "failed");

/** A failed stage stays in its phase until Retry starts the next one. */
const stages = {
  Disabled: { phase: "disabled", phases: idle },
  Preparing: { phase: "preparing", phases: idle },
  PrepareFailed: { phase: "preparing", phases: idle },
  Signing: { phase: "signing", phases: progress("active", "idle", "idle") },
  SignFailed: { phase: "signing", phases: progress("failed", "idle", "idle") },
  Submitting: {
    phase: "submitting",
    phases: progress("done", "active", "idle"),
  },
  SubmissionFailed: {
    phase: "submitting",
    phases: progress("done", "failed", "idle"),
  },
  // Signed in the host; it broadcasts once its approvals are in.
  AwaitingExternal: {
    phase: "awaiting",
    phases: progress("done", "active", "idle"),
  },
  ExternalEnded: {
    phase: "awaiting",
    phases: progress("done", "failed", "idle"),
  },
  Confirming: { phase: "confirming", phases: confirming },
  ConfirmationFailed: { phase: "confirming", phases: confirmationFailed },
  Advancing: { phase: "advancing", phases: confirming },
  AdvanceFailed: { phase: "advancing", phases: confirmationFailed },
  Completed: { phase: "completed", phases: done },
} as const satisfies Record<
  TransactionWorkflowState["_tag"],
  { phase: TransactionExecution["phase"]; phases: TransactionPhaseProgress }
>;

type Transaction = TransactionExecution["transactions"][number];

const projectTransaction = (
  { source, meta }: TransactionWorkflowTransaction,
  context: TransactionWorkflowContext,
  phases: TransactionPhaseProgress,
  ended: boolean
): Transaction => {
  const submission =
    meta.submissionIndex === null
      ? undefined
      : context.submissions[meta.submissionIndex];
  const hash =
    submission?.hash ?? (meta.broadcasted === true ? meta.signedTx : null);
  // What the host holds until it broadcasts; nothing once it ended it.
  const external =
    meta.external === null || meta.broadcasted === true || meta.done || ended
      ? null
      : {
          registered: meta.external.registered,
          progress: meta.external.progress,
        };
  const step = <
    Kind extends typeof source._tag,
    Type extends typeof source.transaction.type,
  >(
    kind: Kind,
    type: Type
  ) =>
    ({
      kind,
      id: source.transaction.id,
      type,
      done: meta.done,
      explorerUrl: meta.url ?? submission?.link ?? null,
      external,
      hash,
      phases,
      // A remote broadcast counts even when this workflow never saw a hash,
      // and so does a request the host accepted: it cannot be cancelled here.
      sent:
        hash !== null ||
        meta.broadcasted === true ||
        external !== null ||
        phases.broadcast === "active",
    }) as const;
  switch (source._tag) {
    case "Borrow":
      return step("Borrow", source.transaction.type);
    case "Yield":
      return step("Yield", source.transaction.type);
    case "Direct":
      return step("Direct", source.transaction.type);
  }
};

type BorrowResult = NonNullable<TransactionExecution["borrowResult"]>;

/** Borrow links submissions in the order they went out, not the latest remote snapshot. */
const borrowResult = ({
  _tag,
  context,
}: TransactionWorkflowState): BorrowResult | null => {
  if (_tag !== "Completed" || context.domain._tag !== "Borrow") return null;
  const transactions: Array<BorrowResult["transactions"][number]> = [];
  for (const { source, link, hash } of context.submissions) {
    if (source._tag === "Borrow" && link) {
      const { id, type } = source.transaction;
      transactions.push({ id, type, explorerUrl: link, hash });
    }
  }
  return { metadata: context.domain.action.metadata, transactions };
};

/** One projection per reported state, shared by Steps, Complete and navigation. */
export const projectTransactionExecution = (
  state: TransactionWorkflowState
): TransactionExecution => {
  const { context } = state;
  const { phase, phases } = stages[state._tag];
  const current = getCurrentTransactionWorkflowTransaction(context);
  const currentId = current?.source.transaction.id;
  const transactions: Array<Transaction> = [];
  for (const batch of context.batches) {
    for (const transaction of batch.transactions) {
      const pending =
        currentId === transaction.source.transaction.id ? phases : idle;
      transactions.push(
        projectTransaction(
          transaction,
          context,
          transaction.meta.done ? done : pending,
          state._tag === "ExternalEnded"
        )
      );
    }
  }
  const failure =
    "error" in state ? projectTransactionFailure(state.error) : null;
  return {
    phase,
    current:
      current === null
        ? null
        : {
            id: current.source.transaction.id,
            acceptsExternalRequest:
              current.source._tag === "Yield" &&
              !current.source.transaction.isMessage,
            inFlight:
              !current.meta.done &&
              state._tag !== "AwaitingExternal" &&
              (phases.broadcast === "active" || phases.confirm === "active"),
          },
    failure,
    retryable:
      failure !== null &&
      getNextTransactionWorkflowStage({ _tag: "Retry", state }) !== null,
    leaveGuarded: isTransactionWorkflowLeaveGuarded(state),
    sent: transactions.some(({ sent }) => sent),
    transactions,
    preparation: context.preparation,
    finalize: context.finalize,
    borrowResult: borrowResult(state),
  };
};
