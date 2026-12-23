import { Match } from "effect";
import type { TFunction } from "i18next";

import type { UnsuccessfulExternalStatus } from "../../../domain/earn/external-request.ts";
import type { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";

/**
 * What went wrong with a flow's transaction, in plain words with what to do
 * next. `detail` is the wallet's or the API's own words, shown muted under
 * it, when they add something the message does not say. `cancelled` says the
 * user declined in the wallet: nothing failed and nothing was sent, so it
 * reads as neutral, not as an error.
 */
export type TransactionFailure = Readonly<{
  readonly cancelled: boolean;
  readonly detail: string | null;
  readonly message: string;
}>;

const externalRequestEndedMessages = {
  CANCELLED: "steps.failure.external_cancelled",
  EXPIRED: "steps.failure.external_expired",
  FAILED: "steps.failure.external_failed",
  REJECTED: "steps.failure.external_rejected",
} as const satisfies Record<UnsuccessfulExternalStatus, string>;

/** A reason short enough to finish the sentence it explains. */
const SHORT_REASON_LENGTH = 80;

// EVM nodes prefix a revert's reason; the user only needs the reason.
const REVERT_PREFIX = /^execution reverted:?\s*/i;

const plain = (message: string): TransactionFailure => ({
  cancelled: false,
  detail: null,
  message,
});

const declined = (t: TFunction, expired: boolean): TransactionFailure => ({
  cancelled: true,
  detail: null,
  message: t(
    expired ? "steps.failure.rejected_expired" : "steps.failure.rejected"
  ),
});

/** A transaction that failed for good, named by its reason when that is short. */
const describeOnChainFailure = (
  t: TFunction,
  reason: string | null
): TransactionFailure => {
  const stripped = reason?.replace(REVERT_PREFIX, "").trim();
  const short = stripped?.replace(/\.$/, "");
  if (!short) return plain(t("steps.failure.failed"));
  return short.length <= SHORT_REASON_LENGTH
    ? plain(t("steps.failure.failed_on_chain", { reason: short }))
    : {
        cancelled: false,
        detail: stripped ?? null,
        message: t("steps.failure.failed"),
      };
};

/**
 * A workflow error as the user reads it: never the internal message, always
 * what happened and what to do next.
 */
export const describeTransactionFailure = (
  t: TFunction,
  failure: TransactionExecution["failure"]
): TransactionFailure | null => {
  if (failure === null) return null;
  return Match.valueTags(failure, {
    AdvanceFailed: () => plain(t("steps.failure.advance_failed")),
    ConfirmationFailed: ({ outcome, reason }) =>
      Match.value(outcome).pipe(
        Match.when("Failed", () => describeOnChainFailure(t, reason)),
        Match.when("Reverted", () => plain(t("steps.failure.reverted"))),
        Match.when("ApprovedTooLittle", () =>
          plain(t("steps.failure.approved_too_little"))
        ),
        Match.when("Dropped", () => plain(t("steps.failure.dropped"))),
        Match.when("Unconfirmed", () => plain(t("steps.failure.unconfirmed"))),
        Match.exhaustive
      ),
    PreparationFailed: () => plain(t("steps.failure.prepare_failed")),
    PreparationRefused: ({ refusal }) => {
      const refused = t("review.action_refused");
      return plain(
        refusal === null
          ? refused
          : t(`errors.${refusal}.title`, { defaultValue: refused })
      );
    },
    PreparationRejected: () => plain(t("steps.prepare_rejected")),
    NotSent: () => plain(t("steps.failure.not_sent")),
    OutcomeUnknown: () => plain(t("steps.failure.outcome_unknown")),
    SubmissionExpired: () => plain(t("steps.failure.submission_expired")),
    SubmissionEnded: ({ reason }) => ({
      cancelled: false,
      detail: reason,
      message: t("steps.failure.submission_ended"),
    }),
    NotRegistered: () => plain(t("steps.failure.external_not_registered")),
    // The host's outcome, not the chain's: nothing reached the network.
    ExternalRequestEnded: ({ outcome }) =>
      plain(t(externalRequestEndedMessages[outcome])),
    NextStepUnavailable: () => plain(t("steps.failure.next_step_unavailable")),
    NextStepInvalid: () => plain(t("steps.failure.next_step_invalid")),
    NextStepExpired: () => plain(t("steps.failure.next_step_expired")),
    Unsignable: () => plain(t("steps.failure.unsignable")),
    EstimateFailed: () => plain(t("steps.failure.estimate_failed")),
    Cancelled: ({ expired }) => declined(t, expired),
    WalletOutcomeUnknown: () =>
      plain(t("steps.failure.wallet_outcome_unknown")),
    WalletFailed: ({ detail }) => ({
      cancelled: false,
      detail,
      message: t("steps.failure.wallet_failed"),
    }),
    WalletUnsupported: ({ detail }) => ({
      cancelled: false,
      detail,
      message: t("steps.failure.wallet_unsupported"),
    }),
    WalletUnavailable: ({ detail }) =>
      plain(
        Match.value(detail).pipe(
          Match.when("account-changed", () =>
            t("steps.failure.account_changed")
          ),
          Match.when("network-changed", () =>
            t("steps.failure.network_changed")
          ),
          Match.when("disconnected", () => t("steps.failure.disconnected")),
          Match.when("state-unavailable", () =>
            t("steps.failure.wallet_failed")
          ),
          Match.exhaustive
        )
      ),
  });
};
