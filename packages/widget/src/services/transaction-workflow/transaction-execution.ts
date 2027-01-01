import { Predicate } from "effect";

import type { DirectTransaction } from "../../domain/action/direct-transaction.ts";
import type { Action as BorrowAction } from "../../domain/borrow/action.ts";
import type { Transaction as BorrowTransaction } from "../../domain/borrow/transaction.ts";
import type { ActionTransaction } from "../../domain/earn/action-models.ts";
import type { UnsuccessfulExternalStatus } from "../../domain/earn/external-request.ts";
import type { TransactionHash } from "../../domain/identity/identifiers.ts";
import { opaque } from "../../shared/effect/held-schema.ts";
import type { ExternalProgress } from "../external-requests/external-requests.ts";
import type {
  TransactionWorkflowPreparation,
  TransactionWorkflowFinalize,
} from "./internal/state.ts";
import type {
  TransactionConfirmationOutcome,
  TransactionPhaseProgress,
  TransactionSignFailureReason,
} from "./transaction-workflow-model.ts";

/** A presentable failure reason without wallet requests, payloads or internal errors. */
type ExecutionFailure =
  | { readonly _tag: "PreparationFailed" }
  | { readonly _tag: "PreparationRejected" }
  /** The API refused the action, by an error with copy of its own if named. */
  | { readonly _tag: "PreparationRefused"; readonly refusal: string | null }
  | { readonly _tag: "Unsignable" }
  | { readonly _tag: "EstimateFailed" }
  /** The user declined; once the step `expired`, only a new Review helps. */
  | { readonly _tag: "Cancelled"; readonly expired: boolean }
  | {
      readonly _tag: "WalletUnavailable";
      readonly detail: Extract<
        TransactionSignFailureReason,
        { _tag: "WalletUnavailable" }
      >["detail"];
    }
  | { readonly _tag: "WalletFailed"; readonly detail: string | null }
  /** The wallet may have sent it without saying so: it is never asked again. */
  | { readonly _tag: "WalletOutcomeUnknown" }
  /** The host can never sign it, with why in its own words. */
  | { readonly _tag: "WalletUnsupported"; readonly detail: string | null }
  | { readonly _tag: "NotSent" }
  /** It was submitted, but nobody could say yet whether it went through. */
  | { readonly _tag: "OutcomeUnknown" }
  /** It expired before anybody could say so: checking again tells no more. */
  | { readonly _tag: "SubmissionExpired" }
  /** The API ended the transaction, with why when it says. */
  | { readonly _tag: "SubmissionEnded"; readonly reason: string | null }
  /** The host accepted the request, but Yield has not recorded it yet. */
  | { readonly _tag: "NotRegistered" }
  /** The host ended the request without broadcasting it: the action ended. */
  | {
      readonly _tag: "ExternalRequestEnded";
      readonly outcome: UnsuccessfulExternalStatus;
    }
  /** The action could not be read before signing its next step. */
  | { readonly _tag: "NextStepUnavailable" }
  /** The action's next step can no longer be signed: a fresh Review can. */
  | { readonly _tag: "NextStepInvalid" }
  /** The step's payload expired while it waited: a fresh Review rebuilds it. */
  | { readonly _tag: "NextStepExpired" }
  | {
      readonly _tag: "ConfirmationFailed";
      readonly outcome: TransactionConfirmationOutcome;
      readonly reason: string | null;
    }
  | { readonly _tag: "AdvanceFailed" };

type ExecutionTransaction = Readonly<{
  id: string;
  done: boolean;
  explorerUrl: string | null;
  /**
   * The External Request the host holds until it broadcasts: whether Yield
   * recorded it yet, and the host's latest progress. Null once broadcast.
   */
  external: Readonly<{
    registered: boolean;
    progress: ExternalProgress | null;
  }> | null;
  hash: TransactionHash | null;
  phases: TransactionPhaseProgress;
  sent: boolean;
}> &
  (
    | { readonly kind: "Borrow"; readonly type: BorrowTransaction["type"] }
    | { readonly kind: "Direct"; readonly type: DirectTransaction["type"] }
    | { readonly kind: "Yield"; readonly type: ActionTransaction["type"] }
  );

type BorrowResult = Readonly<{
  metadata: BorrowAction["metadata"];
  transactions: ReadonlyArray<
    Readonly<
      Pick<BorrowTransaction, "id" | "type"> & {
        explorerUrl: string;
        hash: TransactionHash | null;
      }
    >
  >;
}>;

/** What a Flow Session holds about an Execution, without its private workflow state. */
export type TransactionExecution = Readonly<{
  phase:
    | "disabled"
    | "preparing"
    | "signing"
    | "submitting"
    | "awaiting"
    | "confirming"
    | "advancing"
    | "completed";
  /**
   * Only a broadcast or confirmation in flight is timed by Steps, never one
   * awaiting a host's approvals.
   */
  current: Readonly<{
    id: string;
    inFlight: boolean;
    /** Only a Yield transaction, never a message or Direct Transaction. */
    acceptsExternalRequest: boolean;
  }> | null;
  transactions: ReadonlyArray<ExecutionTransaction>;
  /**
   * What the wallet may still send the current transaction by, and leaving
   * can't take back: `asked`, it has not answered yet; `proposed`, its Safe's
   * owners have yet to approve it, which is no failure. Null for neither.
   */
  walletRequest: "asked" | "proposed" | null;
  failure: ExecutionFailure | null;
  retryable: boolean;
  sent: boolean;
  leaveGuarded: boolean;
  preparation: TransactionWorkflowPreparation | null;
  finalize: TransactionWorkflowFinalize | null;
  borrowResult: BorrowResult | null;
}>;

export const TransactionExecution = opaque(
  "TransactionExecution",
  (value: unknown): value is TransactionExecution =>
    Predicate.isObjectOrArray(value) &&
    "phase" in value &&
    "transactions" in value
);
