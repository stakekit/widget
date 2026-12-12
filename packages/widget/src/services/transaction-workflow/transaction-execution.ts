import { Predicate } from "effect";

import type { DirectTransaction } from "../../domain/action/direct-transaction.ts";
import type { Action as BorrowAction } from "../../domain/borrow/action.ts";
import type { Transaction as BorrowTransaction } from "../../domain/borrow/transaction.ts";
import type { ActionTransaction } from "../../domain/earn/action-models.ts";
import type { TransactionHash } from "../../domain/identity/identifiers.ts";
import { opaque } from "../../shared/effect/held-schema.ts";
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
  | { readonly _tag: "Unsignable" }
  | { readonly _tag: "EstimateFailed" }
  | { readonly _tag: "Cancelled" }
  | {
      readonly _tag: "WalletUnavailable";
      readonly detail: Extract<
        TransactionSignFailureReason,
        { _tag: "WalletUnavailable" }
      >["detail"];
    }
  | { readonly _tag: "WalletFailed"; readonly detail: string | null }
  | { readonly _tag: "NotSent" }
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
    | "confirming"
    | "advancing"
    | "completed";
  /** Only a broadcast or confirmation in flight is timed by Steps. */
  current: Readonly<{ id: string; inFlight: boolean }> | null;
  transactions: ReadonlyArray<ExecutionTransaction>;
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
