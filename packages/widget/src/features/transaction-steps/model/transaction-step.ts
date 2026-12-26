import type { TFunction } from "i18next";

import type {
  TransactionPhaseProgress,
  TransactionWorkflowTransactionView,
} from "../../../services/transaction-workflow/transaction-workflow-model";
import { formatCompactNumber } from "../../../shared/lib/number-format";
import type { TransactionFailure } from "./transaction-failure";

/** How far a step's transaction got. */
export type TransactionStepProgress = Readonly<{
  readonly done: boolean;
  /** The External Request the host holds for it, until it broadcasts. */
  readonly external?: TransactionWorkflowTransactionView["external"];
  readonly phases: TransactionPhaseProgress;
}>;

/** A step sent to the network: being broadcast or confirmed. */
const isInFlight = (phases: TransactionPhaseProgress) =>
  phases.broadcast === "active" || phases.confirm === "active";

/** What a step's failure says: its message, and whether the user declined. */
type TransactionStepFailure = Pick<TransactionFailure, "cancelled"> & {
  readonly message: string | null;
};

/** Where a step stands, and what it says under its state. */
type TransactionStepState = {
  readonly state:
    | "pending"
    | "active"
    | "signing"
    | "broadcasting"
    | "done"
    | "failed"
    | "cancelled";
  readonly message?: string;
};

/**
 * Where a transaction's sign, broadcast and confirm phases put its step, with
 * `failure`, what went wrong, once one failed: a request declined in the
 * wallet reads as cancelled, not failed. A step sent to the network that
 * `slow`ly confirms says it is taking longer than usual; one waiting for the
 * user's signature never does. A step whose External Request the host holds
 * says what it waits for: Yield recording it, approvals, or the broadcast.
 */
export const getTransactionStepState = (
  t: TFunction,
  {
    done,
    external = null,
    failure,
    locale,
    phases,
    slow,
  }: TransactionStepProgress & {
    readonly failure: TransactionStepFailure | null;
    readonly locale: string;
    readonly slow: boolean;
  }
): TransactionStepState => {
  if (done) return { state: "done" };
  if (
    phases.sign === "failed" ||
    phases.broadcast === "failed" ||
    phases.confirm === "failed"
  ) {
    const state = failure?.cancelled ? "cancelled" : "failed";
    return failure?.message ? { message: failure.message, state } : { state };
  }
  if (external !== null) {
    return {
      message: describeExternalWait(t, external, locale),
      state: "active",
    };
  }
  if (phases.sign === "active") return { state: "signing" };
  const slowMessage =
    slow && isInFlight(phases) ? { message: t("steps.slow") } : {};
  if (phases.broadcast === "active") {
    return { state: "broadcasting", ...slowMessage };
  }
  if (phases.confirm === "active") return { state: "active", ...slowMessage };
  if (phases.confirm === "done") return { state: "done" };
  return { state: "pending" };
};

/**
 * The id of the step sent to the network and not yet confirmed, else null:
 * none while a step waits for its signature, or for a host to broadcast it.
 */
export const getInFlightTransactionStepId = (
  steps: ReadonlyArray<TransactionStepProgress & { readonly id: string }>
): string | null =>
  steps.find((step) => !(step.done || step.external) && isInFlight(step.phases))
    ?.id ?? null;

const describeExternalWait = (
  t: TFunction,
  {
    progress,
    registered,
  }: NonNullable<TransactionWorkflowTransactionView["external"]>,
  locale: string
) => {
  if (!registered) return t("steps.external.recording");
  if (progress?.approved) return t("steps.external.awaiting_broadcast");
  return progress?.approvals
    ? t("steps.external.approvals", {
        received: formatCompactNumber(progress.approvals.received, locale),
        required: formatCompactNumber(progress.approvals.required, locale),
      })
    : t("steps.external.awaiting_approval");
};
