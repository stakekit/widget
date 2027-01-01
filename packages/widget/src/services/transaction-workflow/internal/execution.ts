import type { TransactionExecution } from "../transaction-execution.ts";
import {
  getTransactionSignCustomMessage,
  type TransactionPhaseProgress,
  type TransactionPhaseStatus,
  type TransactionWorkflowError,
} from "../transaction-workflow-model.ts";
import { createdLink, getNextTransactionWorkflowStage } from "./model.ts";
import {
  getCurrentTransactionWorkflowTransaction,
  isTransactionDone,
  isTransactionWorkflowLeaveGuarded,
  isWalletOutcomeUnknown,
  type TransactionWorkflowState,
  type TransactionWorkflowTransaction,
} from "./state.ts";

/**
 * The parts of a failure a flow can explain, never the underlying payload;
 * null for a Safe's proposal, which failed at nothing by still waiting.
 */
export const projectTransactionFailure = (
  error: TransactionWorkflowError
): TransactionExecution["failure"] => {
  switch (error._tag) {
    case "TransactionPrepareError":
      if (error.refused) {
        return { _tag: "PreparationRefused", refusal: error.refused.refusal };
      }
      return error.retryable
        ? { _tag: "PreparationFailed" }
        : { _tag: "PreparationRejected" };
    case "TransactionAdvanceError":
      return { _tag: "AdvanceFailed" };
    case "TransactionSubmissionError":
      switch (error.outcome) {
        case "NotRegistered":
          return { _tag: "NotRegistered" };
        case "NotSent":
          return { _tag: "NotSent" };
        case "Unknown":
          return { _tag: "OutcomeUnknown" };
        case "Expired":
          return { _tag: "SubmissionExpired" };
        case "Ended":
          return { _tag: "SubmissionEnded", reason: error.reason };
      }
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
          return { _tag: "Cancelled", expired: reason.expired };
        case "WalletOperationFailed":
          return reason.cause._tag === "WalletRequestCancelledError"
            ? { _tag: "Cancelled", expired: false }
            : {
                _tag: "WalletFailed",
                detail: getTransactionSignCustomMessage(error),
              };
        case "WalletRequestUnsupported":
          return { _tag: "WalletUnsupported", detail: reason.customMessage };
        case "WalletOutcomeUnknown":
          return { _tag: "WalletOutcomeUnknown" };
        case "WalletProposalPending":
          return null;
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
        case "OutsideWalletScope":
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

/**
 * What a transaction's state shows of it. It counts as sent from the moment
 * the wallet is asked for it, while it is being submitted or may have been,
 * and once a host accepted it, unless the host `ended` it: none of these can
 * be cancelled here.
 */
const projectState = (
  { source, state }: TransactionWorkflowTransaction,
  sending: boolean,
  ended: boolean
): Pick<Transaction, "explorerUrl" | "external" | "hash" | "sent"> => {
  const explorerUrl = createdLink(source);
  switch (state._tag) {
    case "Unsigned":
    case "Signed":
      return { explorerUrl, external: null, hash: null, sent: sending };
    case "Asked":
      return { explorerUrl, external: null, hash: null, sent: true };
    case "HostHeld": {
      const { progress, registered } = state;
      const external = ended ? null : { progress, registered };
      return { explorerUrl, external, hash: null, sent: !ended };
    }
    case "Broadcast":
      return {
        explorerUrl: explorerUrl ?? state.link,
        external: null,
        hash: state.hash,
        sent: true,
      };
    case "Confirmed":
      return {
        explorerUrl: state.link,
        external: null,
        hash: state.hash,
        sent: true,
      };
    case "Skipped":
      return { explorerUrl, external: null, hash: null, sent: false };
  }
};

const projectTransaction = (
  transaction: TransactionWorkflowTransaction,
  phases: TransactionPhaseProgress,
  sending: boolean,
  ended: boolean
): Transaction => {
  const { source } = transaction;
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
      done: isTransactionDone(transaction),
      phases,
      ...projectState(transaction, sending, ended),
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

const walletRequestOf = (
  current: TransactionWorkflowTransaction | null
): TransactionExecution["walletRequest"] => {
  if (current?.state._tag !== "Asked") return null;
  return current.state.proposed ? "proposed" : "asked";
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
  const failure =
    "error" in state ? projectTransactionFailure(state.error) : null;
  // A proposal waiting for its Safe's owners is still being signed.
  const { phase, phases } =
    stages[
      state._tag === "SignFailed" && failure === null ? "Signing" : state._tag
    ];
  const current = getCurrentTransactionWorkflowTransaction(context);
  const currentId = current?.source.transaction.id;
  const sending =
    state._tag === "Submitting" ||
    isWalletOutcomeUnknown(state) ||
    (state._tag === "SubmissionFailed" &&
      (state.error.outcome === "Unknown" || state.error.outcome === "Expired"));
  const transactions: Array<Transaction> = [];
  for (const batch of context.batches) {
    for (const transaction of batch.transactions) {
      const isCurrent = currentId === transaction.source.transaction.id;
      const pending = isCurrent ? phases : idle;
      transactions.push(
        projectTransaction(
          transaction,
          isTransactionDone(transaction) ? done : pending,
          isCurrent && sending,
          state._tag === "ExternalEnded"
        )
      );
    }
  }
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
              !isTransactionDone(current) &&
              state._tag !== "AwaitingExternal" &&
              (phases.broadcast === "active" || phases.confirm === "active"),
          },
    walletRequest: walletRequestOf(current),
    failure,
    retryable:
      getNextTransactionWorkflowStage({ _tag: "Retry", state }) !== null,
    leaveGuarded: isTransactionWorkflowLeaveGuarded(state),
    sent: transactions.some(({ sent }) => sent),
    transactions,
    preparation: context.preparation,
    finalize: context.finalize,
    borrowResult: borrowResult(state),
  };
};
