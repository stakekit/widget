import { DateTime, Duration, Effect } from "effect";

import type { Action as BorrowAction } from "../../../domain/borrow/action.ts";
import type { ActionTransactionReceipt } from "../../../domain/earn/action-models.ts";
import type { ExternalRequest } from "../../../domain/earn/external-request.ts";
import type { TransactionHash } from "../../../domain/identity/identifiers.ts";
import type { WalletScopeOwner } from "../../../domain/wallet/wallet-scope.ts";
import {
  type BorrowOperationFailure,
  BorrowOperations,
  YieldOperations,
} from "../../api/operations.ts";
import {
  TransactionSubmissionError,
  TransactionWorkflowInvariantError,
} from "../transaction-workflow-model.ts";
import { requireCurrentWorkflow } from "./current.ts";
import { isCurrentStepExpired } from "./external-request.ts";
import {
  describeBorrowActionMismatch,
  updateCurrentTransactionWorkflowTransaction,
} from "./model.ts";
import type {
  TransactionWorkflowContext,
  TransactionWorkflowTransactionState,
} from "./state.ts";
import { makeAcceptSubmission } from "./submission.ts";

/** What the API holds of a transaction. */
type RecordedTransaction = Readonly<{
  external: ExternalRequest | null;
  hash: TransactionHash | null;
  link: string | null;
  /** Why it failed, when the API says. */
  reason: string | null;
  status: ActionTransactionReceipt["status"];
}>;

/** What the wallet returned and no API acknowledged. */
type HeldState = Extract<
  TransactionWorkflowTransactionState,
  | { readonly _tag: "Signed" }
  | { readonly registered: boolean }
  | { readonly submitted: false }
>;

/**
 * How long after a Solana step expired for signing a payload the API stored
 * may still land: a wallet may give it a new blockhash as it signs, which lasts
 * about 90 seconds.
 */
const storedPayloadGrace = Duration.minutes(2);

/** What a failed submission came to, given what the API holds now. */
const settleSubmission = (
  { hash, status }: RecordedTransaction,
  held: HeldState,
  refused: boolean
): "Ended" | "Sent" | "Sign" | "Submit" | "Unknown" => {
  switch (status) {
    case "BROADCASTED":
    case "PENDING":
    case "NOT_FOUND":
    case "CONFIRMED":
    case "SKIPPED":
      return "Sent";
    case "FAILED":
    case "BLOCKED":
      return "Ended";
    case "SIGNED":
    case "CREATED":
    case "WAITING_FOR_SIGNATURE":
      if (hash !== null) return "Sent";
      // The wallet or its host sent it already: signing would send another.
      if (held._tag !== "Signed") return "Submit";
      if (refused) return "Sign";
      // The API stores a payload before it broadcasts it, so one it holds
      // without a hash may be on its way.
      return status === "SIGNED" ? "Unknown" : "Submit";
  }
};

/**
 * Asks the API what became of a wallet's answer before it is sent again: a
 * response may have been lost, everyone who held it may have left, or the API
 * may have ended the transaction. Returns the workflow with its current
 * transaction confirmed next if it was sent, awaited if a host holds it,
 * submitted if the API never got it, or signed again if the API `refused` its
 * payload and can take another; and how the host `ended` its request, if so.
 * A payload the API holds without saying what became of it is never sent
 * again: a duplicate's rejection could mark one that landed as failed.
 */
export const makeReconcileSubmission = Effect.gen(function* () {
  const [acceptSubmission, borrowOperations, yieldOperations] =
    yield* Effect.all([
      makeAcceptSubmission,
      BorrowOperations,
      YieldOperations,
    ]);

  return Effect.fn("TransactionWorkflow.reconcileSubmission")(function* ({
    context,
    expectedOwner,
    refused,
  }: {
    readonly context: TransactionWorkflowContext;
    readonly expectedOwner: WalletScopeOwner;
    readonly refused: boolean;
  }) {
    const current = yield* requireCurrentWorkflow(context);
    const { state } = current.transaction;
    if (
      current._tag === "Direct" ||
      !(
        state._tag === "Signed" ||
        state._tag === "HostHeld" ||
        (state._tag === "Broadcast" && !state.submitted)
      )
    ) {
      return yield* Effect.die(
        new TransactionWorkflowInvariantError({
          message: "Only a failed API submission can be reconciled.",
          workflowId: current.workflowId,
        })
      );
    }
    const { id } = current.transaction.source.transaction;
    const fail = (
      outcome: "Ended" | "Expired" | "Unknown",
      message: string,
      { cause, reason = null }: { cause?: unknown; reason?: string | null } = {}
    ) =>
      new TransactionSubmissionError({
        batchId: current.batch.id,
        cause,
        message,
        outcome,
        reason,
        refused,
        transactionId: id,
        workflowId: current.workflowId,
      });
    const unread = (cause?: unknown) =>
      fail("Unknown", "The submitted transaction could not be read.", {
        cause,
      });

    const readBorrow = Effect.fnUntraced(function* (
      actionId: BorrowAction["id"]
    ) {
      const read = yield* borrowOperations.getAction(actionId, {
        background: true,
      });
      const transaction = read?.transactions.find(
        (candidate) => candidate.id === id
      );
      if (
        !read ||
        !transaction ||
        describeBorrowActionMismatch(read, expectedOwner) !== null
      ) {
        return null;
      }
      const recorded = {
        external: null,
        hash: null,
        link: null,
        reason: null,
      };
      // A stale action resumes once its transaction is submitted.
      switch (read.status) {
        case "SUCCESS":
          return { ...recorded, status: "CONFIRMED" } as const;
        case "FAILED":
        case "CANCELED":
          return { ...recorded, status: "FAILED" } as const;
        default:
          return { ...recorded, status: transaction.status };
      }
    });
    const read: Effect.Effect<
      RecordedTransaction | null,
      BorrowOperationFailure
    > =
      current._tag === "Borrow"
        ? readBorrow(current.domain.action.id)
        : yieldOperations
            .getTransactionStatus(
              { transactionId: current.transaction.source.transaction.id },
              { background: true }
            )
            .pipe(
              Effect.map(({ error, explorerUrl, external, hash, status }) => ({
                external,
                hash,
                link: explorerUrl ?? null,
                reason: error ?? null,
                status,
              }))
            );
    const recorded = yield* Effect.mapError(read, unread);
    if (!recorded) return yield* unread();

    const now = yield* DateTime.now;
    const holding = (state: TransactionWorkflowTransactionState) =>
      updateCurrentTransactionWorkflowTransaction({
        context,
        update: ({ source }) => ({ source, state }),
      });
    const { external } = recorded;
    // A host holds it, or did: Yield takes no payload for it, only its
    // broadcast's hash, and says how a request without one ended.
    if (
      state._tag !== "Broadcast" &&
      (external?._tag === "Pending" ||
        (external?._tag === "Ended" && recorded.hash === null))
    ) {
      return {
        context: holding({
          _tag: "HostHeld",
          id: external.id,
          progress: null,
          registered: true,
        }),
        ended: external._tag === "Ended" ? external.outcome : null,
      };
    }
    const resume = (context: TransactionWorkflowContext) => ({
      context,
      ended: null,
    });
    switch (settleSubmission(recorded, state, refused)) {
      case "Sent":
        return yield* acceptSubmission(context, {
          hash:
            recorded.hash ?? (state._tag === "Broadcast" ? state.hash : null),
          link: recorded.link,
          signedPayload: state._tag === "Signed" ? state.payload : null,
          source: current.transaction.source,
        }).pipe(Effect.map(resume));
      case "Submit":
        // Signing refuses an expired step, whose payload no node takes now.
        return resume(
          state._tag === "Signed" && isCurrentStepExpired(context, now)
            ? holding({ _tag: "Unsigned" })
            : context
        );
      case "Sign":
        return resume(holding({ _tag: "Unsigned" }));
      case "Ended":
        return yield* fail("Ended", "The API ended the transaction.", {
          reason: recorded.reason,
        });
      case "Unknown":
        return yield* isCurrentStepExpired(context, now, storedPayloadGrace)
          ? fail("Expired", "The transaction expired with its outcome unknown.")
          : unread();
    }
  });
});
