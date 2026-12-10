/**
 * A Yield flow's Execution as Steps and Complete show it (spec §5): its
 * steps, from the workflow's state and the Planned Steps a confidential
 * vault lists until it prepares them, and the transactions Complete links.
 * Copied from the old package's `yield-transaction-workflow.ts`.
 */
import type { TFunction } from "i18next";

import type { TransactionType } from "../../../domain/action/rules.ts";
import type { TransactionHash } from "../../../domain/identity/identifiers.ts";
import type {
  TransactionPhaseProgress,
  TransactionWorkflowContext,
  TransactionWorkflowState,
  YieldTransactionWorkflowInput,
} from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import {
  flattenTransactionWorkflowTransactions,
  getTransactionWorkflowTransactionReference,
  isTransactionWorkflowSent,
  projectTransactionWorkflowTransactions,
} from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { sentenceCaseEnumValue } from "../../../shared/lib/formatters.ts";

export type YieldTransactionCompletionUrl = {
  readonly type: TransactionType;
  readonly url: string;
  /** The sent transaction's hash, when the workflow knows it. */
  readonly hash: TransactionHash | null;
};

export const formatTransactionTypeLabel = (
  type: TransactionType | "DECRYPT" | "ENCRYPT" | "RESET_APPROVAL",
  t: TFunction,
  options?: { readonly context?: "ETHENA_USDE" | undefined }
) =>
  t(`steps.tx_type.${type}`, {
    context: options?.context,
    defaultValue: sentenceCaseEnumValue(type),
  });

export const getYieldTransactionCompletionUrls = (
  context: TransactionWorkflowContext
): ReadonlyArray<YieldTransactionCompletionUrl> =>
  flattenTransactionWorkflowTransactions(context).flatMap(
    (transaction): ReadonlyArray<YieldTransactionCompletionUrl> =>
      transaction.source._tag === "Yield" && transaction.meta.url
        ? [
            {
              hash: getTransactionWorkflowTransactionReference(
                context,
                transaction
              ).hash,
              type: transaction.source.transaction.type,
              url: transaction.meta.url,
            },
          ]
        : []
  );

/**
 * Terminal success of a Yield workflow: every transaction completed, or the
 * engine found none left to sign (all skipped) and started Disabled.
 */
export const isYieldTransactionWorkflowFinished = (
  state: TransactionWorkflowState
) => state._tag === "Completed" || state._tag === "Disabled";

/** One row of Steps: a transaction, or the step that prepares the action. */
export type YieldStepRow = Readonly<{
  readonly done: boolean;
  /** The transaction on a block explorer, once it has been sent. */
  readonly explorerUrl: string | null;
  /** The sent transaction's hash, once it has one. */
  readonly hash: TransactionHash | null;
  readonly id: string;
  readonly phases: TransactionPhaseProgress;
  /** A preparation the API rejected: only going back can change it. */
  readonly rejected: boolean;
  readonly type: TransactionType | "DECRYPT" | "ENCRYPT" | "RESET_APPROVAL";
}>;

/** A step Steps lists before the API returns it: an API leg or a finalize. */
export type PlannedStepType = TransactionType | "DECRYPT";

const idle = { broadcast: "idle", confirm: "idle", sign: "idle" } as const;

// A preparation runs in the browser: its one phase is shown as signing.
const getPreparationPhases = (
  state: TransactionWorkflowState,
  done: boolean
): TransactionPhaseProgress => {
  if (done) return { broadcast: "done", confirm: "done", sign: "done" };
  if (state._tag === "Preparing") return { ...idle, sign: "active" };
  if (state._tag === "PrepareFailed") return { ...idle, sign: "failed" };
  return idle;
};

const toPreparationRow = (
  state: TransactionWorkflowState,
  { done, id, type }: Pick<YieldStepRow, "done" | "id" | "type">
): YieldStepRow => ({
  done,
  explorerUrl: null,
  hash: null,
  id,
  phases: getPreparationPhases(state, done),
  rejected: !done && state._tag === "PrepareFailed" && !state.error.retryable,
  type,
});

/**
 * The planned steps still to come: all until the action is prepared, then an
 * instant exit's finalize and what follows it until that is prepared too.
 */
const getPendingPlannedSteps = (
  context: TransactionWorkflowContext,
  planned: ReadonlyArray<PlannedStepType>
) => {
  const { finalize, preparation } = context;
  if (preparation && !preparation.done) return planned;
  const finalizeIndex = planned.indexOf("DECRYPT");
  if (finalizeIndex === -1 || finalize?.done) return [];
  return planned.slice(finalize ? finalizeIndex + 1 : finalizeIndex);
};

export const getYieldTransactionStepsView = (
  machineState: TransactionWorkflowState,
  {
    plannedStepTypes,
    yieldId,
  }: Pick<YieldTransactionWorkflowInput, "yieldId"> & {
    /** The Planned Steps a confidential flow lists until it prepares them. */
    readonly plannedStepTypes: ReadonlyArray<PlannedStepType>;
  }
) => {
  const { finalize, preparation } = machineState.context;
  const preparationRows: ReadonlyArray<YieldStepRow> = preparation
    ? [
        toPreparationRow(machineState, {
          done: preparation.done,
          id: `prepare-${preparation.step}`,
          type: preparation.step === "encrypt" ? "ENCRYPT" : "DECRYPT",
        }),
      ]
    : [];
  // Presentation only, never signed: the API returns its transactions later.
  const plannedRows = getPendingPlannedSteps(
    machineState.context,
    plannedStepTypes
  ).map((type, index): YieldStepRow => ({
    done: false,
    explorerUrl: null,
    hash: null,
    id: `planned-${index}-${type}`,
    phases: idle,
    rejected: false,
    type,
  }));
  const transactions = projectTransactionWorkflowTransactions(machineState);
  const transactionRows = transactions.flatMap(
    ({
      explorerUrl,
      done,
      hash,
      progress,
      source,
    }): ReadonlyArray<YieldStepRow> =>
      source._tag === "Borrow"
        ? []
        : [
            {
              done,
              explorerUrl,
              hash,
              id: source.transaction.id,
              phases: progress.phases,
              rejected: false,
              type: source.transaction.type,
            },
          ]
  );
  // A finalize sits after the unwrap it decrypts, before what it prepared.
  const actionRows = finalize
    ? [
        ...transactionRows.slice(0, finalize.position),
        toPreparationRow(machineState, {
          done: finalize.done,
          id: "finalize-decrypt",
          type: "DECRYPT",
        }),
        ...transactionRows.slice(finalize.position),
      ]
    : transactionRows;
  return {
    /** What failed, while the workflow waits on Retry. */
    error: "error" in machineState ? machineState.error : null,
    /** Headers count the steps only when the list is known upfront. */
    numbered: preparation === null,
    /**
     * An API transaction confirmed, so the action waits for its next one
     * and Activity offers Continue. A preparation, a direct transaction or
     * a skipped approval leaves the API action untouched.
     */
    resumable: transactions.some(
      ({ done, source }) => source._tag === "Yield" && done
    ),
    retryable:
      (machineState._tag === "PrepareFailed" && machineState.error.retryable) ||
      machineState._tag === "SignFailed" ||
      machineState._tag === "SubmissionFailed" ||
      machineState._tag === "ConfirmationFailed" ||
      machineState._tag === "AdvanceFailed",
    /** What is sent cannot be called back, so Steps no longer offers Cancel. */
    sent: isTransactionWorkflowSent(transactions),
    txStates: [...preparationRows, ...actionRows, ...plannedRows],
    yieldId,
  } as const;
};
