/** Yield adds confidential preparation and Planned Steps to the workflow's transactions. */
import type { TFunction } from "i18next";

import type { TransactionType } from "../../../domain/action/rules.ts";
import { getConfidentialAssetToken } from "../../../domain/earn/confidential.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type {
  TransactionHash,
  YieldId,
} from "../../../domain/identity/identifiers.ts";
import type { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import type { TransactionPhaseProgress } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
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
  transactions: TransactionExecution["transactions"]
): ReadonlyArray<YieldTransactionCompletionUrl> => {
  const links: Array<YieldTransactionCompletionUrl> = [];
  for (const { kind, type, explorerUrl, hash } of transactions) {
    if (kind === "Yield" && explorerUrl)
      links.push({ type, hash, url: explorerUrl });
  }
  return links;
};

/**
 * Terminal success of a Yield workflow: every transaction completed, or the
 * engine found none left to sign (all skipped) and started Disabled.
 */
export const isYieldTransactionWorkflowFinished = ({
  phase,
}: TransactionExecution) => phase === "completed" || phase === "disabled";

/** A failure Retry can't fix ends the action: nothing continues it later. */
export const hasExecutionEnded = ({
  failure,
  retryable,
}: TransactionExecution) => failure !== null && !retryable;

/** The wallet has yet to answer, or Yield to record the request it accepted. */
export const awaitsWallet = ({ phase, transactions }: TransactionExecution) =>
  phase === "signing" ||
  transactions.some(({ external }) => external?.registered === false);

/**
 * The symbol of the Confidential Token a deposit's tokens are already wrapped
 * into, which the same deposit submitted again would wrap more of; null
 * before its wrap confirmed.
 */
export const wrappedTokenOf = (
  { transactions }: TransactionExecution,
  yieldDto: EarnYieldWithProvider
) =>
  transactions.some(
    ({ done, kind, type }) => done && kind === "Direct" && type === "WRAP"
  )
    ? (getConfidentialAssetToken(yieldDto)?.symbol ?? null)
    : null;

/** One row of Steps: a transaction, or the step that prepares the action. */
export type YieldStepRow = Readonly<{
  readonly done: boolean;
  /** The transaction on a block explorer, once it has been sent. */
  readonly explorerUrl: string | null;
  /** The External Request the host holds for a transaction, until broadcast. */
  readonly external?: TransactionExecution["transactions"][number]["external"];
  /** The sent transaction's hash, once it has one. */
  readonly hash: TransactionHash | null;
  readonly id: string;
  readonly phases: TransactionPhaseProgress;
  /** Why a preparation failed. */
  readonly failure?: TransactionExecution["failure"];
  readonly type: TransactionType | "DECRYPT" | "ENCRYPT" | "RESET_APPROVAL";
}>;

/** A step Steps lists before the API returns it: an API leg or a finalize. */
export type PlannedStepType = TransactionType | "DECRYPT";

const idle = { broadcast: "idle", confirm: "idle", sign: "idle" } as const;
const preparationDone = {
  broadcast: "done",
  confirm: "done",
  sign: "done",
} as const;
const preparingNow = { ...idle, sign: "active" } as const;
const preparationFailed = { ...idle, sign: "failed" } as const;

// A preparation runs in the browser: its one phase is shown as signing.
const toPreparationRow = (
  execution: TransactionExecution,
  { done, id, type }: Pick<YieldStepRow, "done" | "id" | "type">
): YieldStepRow => {
  const failed = execution.failure !== null;
  const active = !done && execution.phase === "preparing";
  const preparing = failed ? preparationFailed : preparingNow;
  const pending = active ? preparing : idle;
  return {
    done,
    explorerUrl: null,
    hash: null,
    id,
    phases: done ? preparationDone : pending,
    failure: active ? execution.failure : null,
    type,
  };
};
/** What comes after preparation, then after an instant exit's finalize. */
const firstPlannedStep = (
  { finalize, preparation }: TransactionExecution,
  planned: ReadonlyArray<PlannedStepType>
) => {
  if (preparation && !preparation.done) return 0;
  const finalizeIndex = planned.indexOf("DECRYPT");
  if (finalizeIndex === -1 || finalize?.done) return planned.length;
  return finalize ? finalizeIndex + 1 : finalizeIndex;
};

export const getYieldTransactionStepsView = (
  execution: TransactionExecution,
  {
    plannedStepTypes,
    yieldId,
  }: Readonly<{
    plannedStepTypes: ReadonlyArray<PlannedStepType>;
    yieldId: YieldId;
  }>
) => {
  const { finalize, preparation, transactions } = execution;
  const txStates: Array<YieldStepRow> = [];
  if (preparation) {
    txStates.push(
      toPreparationRow(execution, {
        done: preparation.done,
        id: `prepare-${preparation.step}`,
        type: preparation.step === "encrypt" ? "ENCRYPT" : "DECRYPT",
      })
    );
  }
  for (const transaction of transactions) {
    if (transaction.kind !== "Borrow") txStates.push(transaction);
  }
  // A finalize sits after the unwrap it decrypts, before what it prepared.
  if (finalize) {
    txStates.splice(
      finalize.position + (preparation ? 1 : 0),
      0,
      toPreparationRow(execution, {
        done: finalize.done,
        id: "finalize-decrypt",
        type: "DECRYPT",
      })
    );
  }
  // Presentation only, never signed: the API returns its transactions later.
  const first = firstPlannedStep(execution, plannedStepTypes);
  for (let index = first; index < plannedStepTypes.length; index++) {
    const type = plannedStepTypes[index];
    if (type !== undefined)
      txStates.push({
        done: false,
        explorerUrl: null,
        hash: null,
        id: `planned-${index - first}-${type}`,
        phases: idle,
        type,
      });
  }
  return {
    numbered: preparation === null,
    // A previous confirmation cannot recover a request Yield hasn't saved.
    resumable:
      !hasExecutionEnded(execution) &&
      (transactions.find(({ external }) => external !== null)?.external
        ?.registered ??
        transactions.some(({ done, kind }) => kind === "Yield" && done)),
    txStates,
    yieldId,
  } as const;
};
