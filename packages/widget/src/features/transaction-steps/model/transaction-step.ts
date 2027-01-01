import type { TFunction } from "i18next";

import type { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import type { TransactionPhaseProgress } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { formatCompactNumber } from "../../../shared/lib/number-format.ts";
import type { TransactionFailure } from "./transaction-failure.ts";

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
 * One `proposed` to a Safe waits for its owners, not for the user's signature.
 */
export const getTransactionStepState = (
  t: TFunction,
  {
    done,
    external = null,
    failure,
    locale,
    phases,
    proposed = false,
    slow,
  }: {
    readonly done: boolean;
    readonly external?: TransactionExecution["transactions"][number]["external"];
    readonly failure: TransactionStepFailure | null;
    readonly locale: string;
    readonly phases: TransactionPhaseProgress;
    readonly proposed?: boolean;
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
      message: describeExternalWait(t, locale, external),
      state: "active",
    };
  }
  if (phases.sign === "active") {
    return proposed
      ? { message: t("steps.awaiting_owners"), state: "active" }
      : { state: "signing" };
  }
  const slowMessage = slow ? { message: t("steps.slow") } : {};
  if (phases.broadcast === "active") {
    return { state: "broadcasting", ...slowMessage };
  }
  if (phases.confirm === "active") return { state: "active", ...slowMessage };
  if (phases.confirm === "done") return { state: "done" };
  return { state: "pending" };
};

const describeExternalWait = (
  t: TFunction,
  locale: string,
  {
    progress,
    registered,
  }: NonNullable<TransactionExecution["transactions"][number]["external"]>
) => {
  if (!registered) return t("steps.external.recording");
  if (progress?.approved) return t("steps.external.awaiting_broadcast");
  const approvals = progress?.approvals;
  return approvals
    ? t("steps.external.approvals", {
        received: formatCompactNumber(approvals.received, locale),
        required: formatCompactNumber(approvals.required, locale),
      })
    : t("steps.external.awaiting_approval");
};
