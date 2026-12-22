import { Data, Effect, Match, Ref, Schedule } from "effect";
import { isHex } from "viem";

import { isTransactionError } from "../../../domain/action/rules.ts";
import type { Action as BorrowAction } from "../../../domain/borrow/action.ts";
import { TransactionHash } from "../../../domain/identity/identifiers.ts";
import {
  type BorrowOperationFailure,
  BorrowOperations,
  isTransientApiFailure,
  YieldOperations,
} from "../../api/operations.ts";
import { EvmRpc } from "../../evm-rpc/evm-rpc.ts";
import {
  type DirectTransactionLedger,
  TransactionConfirmationError,
  type TransactionConfirmationOutcome,
  type TransactionWorkflowInput,
} from "../transaction-workflow-model.ts";
import { requireCurrentWorkflow } from "./current.ts";
import { recordDirectTransaction, rememberSender } from "./ledger.ts";
import {
  confirmCurrentTransactionWorkflowTransaction,
  describeBorrowActionMismatch,
  isTransactionWorkflowDoneStatus,
  reconcileBorrowTransactionWorkflowBatch,
  updateCurrentTransactionWorkflowTransaction,
} from "./model.ts";
import type { TransactionWorkflowContext } from "./state.ts";

class ConfirmationPendingError extends Data.TaggedError(
  "ConfirmationPendingError"
)<{
  /** Why its status could not be read, if that is why. */
  readonly cause?: unknown;
}> {}

/**
 * How long a pending transaction is checked before Retry is offered. The
 * checks run in the background: only the end of the window, or a read that
 * cannot succeed later, is a failure to show.
 */
const confirmationWindowSeconds = 296;

class ApprovedTooLittleError extends Data.TaggedError(
  "ApprovedTooLittleError"
) {}

/** A node may answer with the allowance before an approval it just mined. */
const allowancePoll = { interval: "1 second", times: 3 } as const;

type ConfirmationCheckResult =
  | {
      readonly _tag: "Yield";
      readonly explorerUrl: string | null;
    }
  | {
      readonly _tag: "Borrow";
      readonly action: BorrowAction;
      readonly explorerUrl: null;
    };

export const makeConfirmCurrent = Effect.gen(function* () {
  const [borrowOperations, evmRpc, yieldOperations] = yield* Effect.all([
    BorrowOperations,
    EvmRpc,
    YieldOperations,
  ]);

  return Effect.fn("TransactionWorkflow.confirmCurrent")(function* ({
    context,
    input,
    latestContextRef,
    ledger,
  }: {
    readonly context: TransactionWorkflowContext;
    readonly input: TransactionWorkflowInput;
    readonly latestContextRef: Ref.Ref<TransactionWorkflowContext>;
    readonly ledger: DirectTransactionLedger;
  }) {
    const current = yield* requireCurrentWorkflow(context);
    const { batch, transaction, workflowId } = current;
    const { source } = transaction;
    const makeError = (
      outcome: TransactionConfirmationOutcome,
      message: string,
      { cause, reason = null }: { cause?: unknown; reason?: string | null }
    ) =>
      new TransactionConfirmationError({
        batchId: batch.id,
        cause,
        message,
        network: source.transaction.network,
        outcome,
        reason,
        transactionId: source.transaction.id,
        workflowId,
      });
    /** Its outcome could not be learned: retrying checks again. */
    const fail = (message: string, cause?: unknown) =>
      makeError("Unconfirmed", message, { cause });
    /** The API says it failed, with why when it says. */
    const failed = (message: string, reason: string | null) =>
      makeError("Failed", message, { reason });

    /** A read that failed for a moment is one more poll, not the end of it. */
    const unreadStatus = (cause: BorrowOperationFailure) =>
      isTransientApiFailure(cause)
        ? new ConfirmationPendingError({ cause })
        : fail("The transaction status could not be read.", cause);

    if (current._tag === "Direct") {
      const direct = current.transaction.source.transaction;
      const { chainId, data, to } = direct;
      const { state } = current.transaction;
      const hash = state._tag === "Broadcast" ? state.hash : null;
      if (!hash) return yield* fail("The transaction hash is not available.");
      // viem takes hex, and an EVM wallet answers in it.
      if (!isHex(hash)) {
        return yield* fail("The transaction hash is not EVM hex.");
      }
      const sender = yield* rememberSender(evmRpc, ledger, direct, hash);
      const outcome = yield* evmRpc
        .awaitOutcome({ chainId, data, hash, sender, to })
        .pipe(
          Effect.mapError((cause) =>
            fail("The transaction receipt could not be read.", cause)
          )
        );

      /** Fails it so that Retry signs it again. */
      const failUnsigned = Effect.fnUntraced(function* (
        reported: TransactionConfirmationOutcome,
        message: string
      ) {
        yield* recordDirectTransaction(ledger, direct, null);
        yield* Ref.update(latestContextRef, (latest) =>
          updateCurrentTransactionWorkflowTransaction({
            context: latest,
            update: ({ source }) => ({ source, state: { _tag: "Unsigned" } }),
          })
        );
        return yield* makeError(reported, message, {});
      });

      // Neither spent anything.
      if (outcome._tag === "Reverted") {
        return yield* failUnsigned("Reverted", "The transaction reverted.");
      }
      if (outcome._tag === "Dropped") {
        return yield* failUnsigned("Dropped", "The transaction was dropped.");
      }

      const { approval, type } = direct;
      if (type === "APPROVAL" && approval) {
        const covered = yield* evmRpc
          .readAllowance({ chainId, ...approval })
          .pipe(
            Effect.filterOrFail(
              (allowance) => allowance >= approval.amount,
              () => new ApprovedTooLittleError()
            ),
            Effect.retry({
              schedule: Schedule.spaced(allowancePoll.interval),
              times: allowancePoll.times,
            }),
            Effect.as(true),
            Effect.catchTag("ApprovedTooLittleError", () =>
              Effect.succeed(false)
            ),
            Effect.mapError((cause) =>
              fail("The approved allowance could not be read.", cause)
            )
          );
        if (!covered) {
          return yield* failUnsigned(
            "ApprovedTooLittle",
            "The wallet approved less than the amount."
          );
        }
      }

      // Sped up in the wallet, it was mined with another hash.
      const finalHash = TransactionHash.make(outcome.hash);
      yield* recordDirectTransaction(ledger, direct, {
        _tag: "Confirmed",
        hash: finalHash,
      });
      return {
        context: confirmCurrentTransactionWorkflowTransaction({
          context: updateCurrentTransactionWorkflowTransaction({
            context,
            update: ({ source }) => ({
              source,
              state: {
                _tag: "Broadcast",
                hash: finalHash,
                link: null,
                submitted: true,
              },
            }),
          }),
          explorerUrl: evmRpc.explorerUrl({ chainId, hash: outcome.hash }),
          terminal: false,
        }),
      };
    }

    const check = Match.value(current).pipe(
      Match.tag("Yield", ({ transaction }) => {
        const { source } = transaction;

        return yieldOperations
          .getTransactionStatus(
            { transactionId: source.transaction.id },
            { background: true }
          )
          .pipe(
            Effect.mapError(unreadStatus),
            Effect.flatMap(
              (
                status
              ): Effect.Effect<
                ConfirmationCheckResult,
                ConfirmationPendingError | TransactionConfirmationError
              > => {
                if (isTransactionError(status.status)) {
                  return Effect.fail(
                    failed(
                      `Transaction ended with ${status.status} status.`,
                      status.error ?? null
                    )
                  );
                }

                return isTransactionWorkflowDoneStatus(status.status)
                  ? Effect.succeed({
                      _tag: "Yield",
                      explorerUrl: status.explorerUrl ?? null,
                    })
                  : Effect.fail(new ConfirmationPendingError({}));
              }
            )
          );
      }),
      Match.tag("Borrow", ({ domain, transaction }) => {
        const { source } = transaction;

        return borrowOperations
          .getAction(domain.action.id, { background: true })
          .pipe(
            Effect.mapError(unreadStatus),
            Effect.tap((action) => {
              const mismatch =
                action &&
                describeBorrowActionMismatch(action, input.walletScope);
              return mismatch ? Effect.fail(fail(mismatch)) : Effect.void;
            }),
            Effect.tap((action) =>
              action
                ? Ref.update(latestContextRef, (latest) =>
                    reconcileBorrowTransactionWorkflowBatch({
                      action,
                      context: latest,
                    })
                  )
                : Effect.void
            ),
            Effect.flatMap(
              (
                action
              ): Effect.Effect<
                ConfirmationCheckResult,
                ConfirmationPendingError | TransactionConfirmationError
              > => {
                if (!action) {
                  return Effect.fail(fail("Borrow action was not found."));
                }

                // A stale action's transaction may still be on its way, so
                // the transaction's own status tells.
                if (
                  action.status === "FAILED" ||
                  action.status === "CANCELED"
                ) {
                  return Effect.fail(
                    failed(
                      `Borrow action ended with ${action.status} status.`,
                      null
                    )
                  );
                }

                const updated = action.transactions.find(
                  (candidate) => candidate.id === source.transaction.id
                );

                if (action.status === "SUCCESS") {
                  return Effect.succeed({
                    _tag: "Borrow",
                    action,
                    explorerUrl: null,
                  });
                }

                if (!updated) {
                  return Effect.fail(
                    fail(
                      "Borrow transaction was not present in the action response."
                    )
                  );
                }

                if (updated.status === "FAILED") {
                  return Effect.fail(
                    failed("Borrow transaction ended with FAILED status.", null)
                  );
                }
                if (updated.status === "NOT_FOUND") {
                  return Effect.fail(
                    fail("Borrow transaction ended with NOT_FOUND status.")
                  );
                }

                return isTransactionWorkflowDoneStatus(updated.status)
                  ? Effect.succeed({
                      _tag: "Borrow",
                      action,
                      explorerUrl: null,
                    })
                  : Effect.fail(new ConfirmationPendingError({}));
              }
            )
          );
      }),
      Match.exhaustive
    );

    const intervalSeconds = input._tag === "Borrow" ? 2 : 4;
    const result = yield* check.pipe(
      Effect.retry({
        schedule: Schedule.spaced(`${intervalSeconds} seconds`),
        times: confirmationWindowSeconds / intervalSeconds,
        while: (error) => error._tag === "ConfirmationPendingError",
      }),
      Effect.mapError((error) =>
        error._tag === "ConfirmationPendingError"
          ? fail("Transaction confirmation polling was exhausted.", error.cause)
          : error
      )
    );

    // A successful Borrow action is terminal: nothing in the batch is signed.
    return {
      context: confirmCurrentTransactionWorkflowTransaction({
        context:
          result._tag === "Borrow"
            ? reconcileBorrowTransactionWorkflowBatch({
                action: result.action,
                context,
              })
            : context,
        explorerUrl: result.explorerUrl,
        terminal:
          result._tag === "Borrow" && result.action.status === "SUCCESS",
      }),
    };
  });
});
