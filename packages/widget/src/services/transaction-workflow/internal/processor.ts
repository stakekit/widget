import {
  Effect,
  Match,
  Option,
  Predicate,
  Queue,
  Ref,
  SubscriptionRef,
} from "effect";

import type { UnsuccessfulExternalStatus } from "../../../domain/earn/external-request.ts";
import {
  makeDirectTransactionLedger,
  type TransactionSignError,
  type TransactionWorkflowInput,
  TransactionWorkflowInvariantError,
} from "../transaction-workflow-model.ts";
import { makeAdvanceBatch } from "./advancement.ts";
import { makeCheckApproval } from "./approval-check.ts";
import { makeConfirmCurrent } from "./confirmation.ts";
import {
  makeAwaitExternalOutcome,
  makeCheckNextStep,
  makeTrackHostBroadcast,
  settleExternalRequest,
  withExternalProgress,
} from "./external-request.ts";
import {
  getNextTransactionWorkflowStage,
  getTransactionWorkflowId,
  makeExternalRequestEndedError,
  markCurrentTransactionWorkflowTransactionAsked,
  markCurrentTransactionWorkflowTransactionUnsigned,
  type TransactionWorkflowStage,
  updateCurrentTransactionWorkflowTransaction,
} from "./model.ts";
import { makePrepareAction } from "./preparation.ts";
import { makeReconcileSubmission } from "./reconciliation.ts";
import { makeSignCurrent } from "./signing.ts";
import {
  findTransaction,
  getCurrentTransactionWorkflowBatch,
  getCurrentTransactionWorkflowTransaction,
  isFinalizePending,
  isSubmissionOver,
  isTransactionDone,
  type TransactionWorkflowContext,
  type TransactionWorkflowState,
} from "./state.ts";
import { makeSubmitCurrent } from "./submission.ts";
import type { WalletRequests } from "./wallet-requests.ts";

export const makeTransactionWorkflowProcessor = Effect.fn(
  "makeTransactionWorkflowProcessor"
)(function* (requests: WalletRequests) {
  const advanceBatch = yield* makeAdvanceBatch;
  const awaitExternalOutcome = yield* makeAwaitExternalOutcome;
  const checkApproval = yield* makeCheckApproval;
  const checkNextStep = yield* makeCheckNextStep;
  const confirmCurrent = yield* makeConfirmCurrent;
  const { finalizeUnwrap, prepareAction } = yield* makePrepareAction;
  const { followProposal, joinWalletRequest, prepareAndSign } =
    yield* makeSignCurrent(requests);
  const reconcileSubmission = yield* makeReconcileSubmission;
  const submitCurrent = yield* makeSubmitCurrent(requests);
  const trackHostBroadcast = yield* makeTrackHostBroadcast;

  return ({
    execution,
    input,
    queue,
    resourcesChanged,
    stateRef,
  }: {
    /** Identifies this workflow to the wallet and among a request's holders. */
    readonly execution: symbol;
    readonly input: TransactionWorkflowInput;
    /** The failed states Retry was dispatched from, oldest first. */
    readonly queue: Queue.Queue<TransactionWorkflowState>;
    /** Announces that on-chain state owned by the workflow wallet changed. */
    readonly resourcesChanged: Effect.Effect<void>;
    readonly stateRef: SubscriptionRef.SubscriptionRef<TransactionWorkflowState>;
  }) => {
    // Only a confidential workflow holds Direct transactions.
    const ledger =
      input._tag === "Confidential"
        ? input.ledger
        : makeDirectTransactionLedger();

    /**
     * A failed action still changed the wallet if any of its transactions
     * confirmed — locally, or in the latest Borrow action response when the
     * action failed before local confirmation caught up.
     */
    const settleFailed = (
      state: Extract<
        TransactionWorkflowState,
        {
          readonly _tag:
            | "AdvanceFailed"
            | "ConfirmationFailed"
            | "ExternalEnded"
            | "SubmissionFailed";
        }
      >
    ) =>
      SubscriptionRef.set(stateRef, state).pipe(
        Effect.andThen(
          findTransaction(state.context, isTransactionDone) ||
            (state.context.domain._tag === "Borrow" &&
              state.context.domain.action.transactions.some(
                (transaction) => transaction.status === "CONFIRMED"
              ))
            ? resourcesChanged
            : Effect.void
        )
      );

    /** The host ended the External Request, and with it the action. */
    const endExternal = (
      context: TransactionWorkflowContext,
      outcome: UnsuccessfulExternalStatus
    ) =>
      settleFailed({
        _tag: "ExternalEnded",
        context,
        error: makeExternalRequestEndedError(context, outcome),
      });

    /**
     * Publishes a stage's active state and runs its operation, then publishes
     * how it failed or continues with what it produced.
     */
    const runStage = <A, E>({
      active,
      onFailure,
      onSuccess,
      operation,
    }: {
      readonly active: Extract<
        TransactionWorkflowState,
        {
          readonly _tag:
            | "Preparing"
            | "Signing"
            | "Submitting"
            | "AwaitingExternal"
            | "Confirming"
            | "Advancing";
        }
      >;
      readonly onFailure: (error: E) => Effect.Effect<void>;
      readonly onSuccess: (result: A) => Effect.Effect<void>;
      readonly operation: Effect.Effect<A, E>;
    }): Effect.Effect<void> =>
      SubscriptionRef.set(stateRef, active).pipe(
        Effect.andThen(operation),
        Effect.matchEffect({ onFailure, onSuccess })
      );

    // A pending finalize prepares the unwrap's WITHDRAW; else the action.
    const prepare = (
      context: TransactionWorkflowContext
    ): Effect.Effect<void> => {
      if (input._tag !== "Confidential") {
        return Effect.die(
          new TransactionWorkflowInvariantError({
            message: "Only a confidential workflow prepares its action.",
            workflowId: getTransactionWorkflowId(context.domain),
          })
        );
      }
      return runStage({
        active: { _tag: "Preparing", context },
        operation:
          isFinalizePending(context) && input.finalizeUnwrap
            ? finalizeUnwrap({
                chainId: input.finalizeUnwrap.chainId,
                context,
                input,
              })
            : prepareAction({ context, input }),
        onFailure: (error) =>
          SubscriptionRef.set(stateRef, {
            _tag: "PrepareFailed",
            context,
            error,
          }),
        onSuccess: continueFrom,
      });
    };

    /** From here on the wallet may send the transaction being signed. */
    const onAsked = SubscriptionRef.update(stateRef, (state) =>
      state._tag === "Signing"
        ? {
            ...state,
            context: markCurrentTransactionWorkflowTransactionAsked(
              state.context
            ),
          }
        : state
    );

    /** Signs the current transaction, or finds what it needs instead. */
    const signCurrent = Effect.fnUntraced(function* (
      context: TransactionWorkflowContext
    ) {
      const signing = {
        context,
        execution,
        expectedOwner: input.walletScope,
        ledger,
        onAsked,
      };
      const joined = yield* joinWalletRequest(signing);
      if (Option.isSome(joined)) {
        return { _tag: "Signed", ...joined.value } as const;
      }
      const next = yield* checkNextStep({
        context,
        continuation: input._tag === "Yield" && input.continuation === true,
        expectedOwner: input.walletScope,
      }).pipe(
        Effect.catchIf(
          ({ reason }) => reason._tag === "NextStepExpired",
          // Proposed to a Safe before it expired, it may have been sent since.
          Effect.fnUntraced(function* (expired: TransactionSignError) {
            const followed = yield* followProposal(signing);
            if (Option.isNone(followed)) return yield* expired;
            return { _tag: "Signed", ...followed.value } as const;
          })
        )
      );
      if (next._tag !== "Sign") return next;
      const check = yield* checkApproval(next.context);
      if (check._tag === "Continue") return check;
      const signed = yield* prepareAndSign({
        ...signing,
        context: next.context,
      });
      return { _tag: "Signed", ...signed } as const;
    });

    const sign = (context: TransactionWorkflowContext): Effect.Effect<void> =>
      runStage({
        active: { _tag: "Signing", context },
        operation: signCurrent(context),
        onFailure: (error) =>
          SubscriptionRef.set(stateRef, {
            _tag: "SignFailed",
            context: markCurrentTransactionWorkflowTransactionUnsigned(
              context,
              error.reason._tag
            ),
            error,
          }),
        onSuccess: (result) => {
          // A step sent elsewhere, and an approval that was skipped or now
          // resets first, move on.
          if (result._tag === "Continue") return continueFrom(result.context);
          // Another session already handed this step to the host.
          if (result._tag === "Await") {
            return run({ _tag: "AwaitExternal" }, result.context);
          }
          // Its host already ended the request another session made.
          if (result._tag === "Ended") {
            return endExternal(result.context, result.outcome);
          }
          const { signed, unattended } = result;
          const current = getCurrentTransactionWorkflowTransaction(signed);
          const batch = getCurrentTransactionWorkflowBatch(signed);

          if (!current || !batch) {
            return Effect.die(
              new TransactionWorkflowInvariantError({
                message: "Signing completed without a current transaction.",
                workflowId: getTransactionWorkflowId(signed.domain),
              })
            );
          }

          // Whoever left it may have sent it, so the API is asked first.
          return run(
            unattended
              ? { _tag: "Reconcile", refused: false }
              : { _tag: "Submit" },
            signed
          );
        },
      });

    const submit = (context: TransactionWorkflowContext): Effect.Effect<void> =>
      runStage({
        active: { _tag: "Submitting", context },
        operation: submitCurrent({ context, execution, ledger }),
        onFailure: (error) => {
          const failed = (context: TransactionWorkflowContext) =>
            SubscriptionRef.set(stateRef, {
              _tag: "SubmissionFailed",
              context,
              error,
            });
          // A payload the node refused cannot be sent again: it is not kept.
          return Predicate.isTagged(error.cause, "EvmBroadcastRejectedError")
            ? requests.forget(execution).pipe(
                Effect.andThen(
                  failed(
                    updateCurrentTransactionWorkflowTransaction({
                      context,
                      update: ({ source }) => ({
                        source,
                        state: { _tag: "Unsigned" },
                      }),
                    })
                  )
                )
              )
            : failed(context);
        },
        onSuccess: continueFrom,
      });

    /**
     * What the API's record of an answer means for the wallet request: it is
     * still to be sent if nothing changed, forgotten if the wallet is to sign
     * again, and settled otherwise.
     */
    const releaseReconciled = (
      held: TransactionWorkflowContext,
      reconciled: TransactionWorkflowContext
    ) => {
      if (reconciled === held) return Effect.void;
      return getCurrentTransactionWorkflowTransaction(reconciled)?.state
        ._tag === "Unsigned"
        ? requests.forget(execution)
        : requests.settle(execution);
    };

    const reconcile = (
      context: TransactionWorkflowContext,
      refused: boolean
    ): Effect.Effect<void> =>
      runStage({
        active: { _tag: "Submitting", context },
        operation: reconcileSubmission({
          context,
          expectedOwner: input.walletScope,
          refused,
        }),
        onFailure: (error) =>
          (isSubmissionOver(error)
            ? requests.settle(execution)
            : Effect.void
          ).pipe(
            Effect.andThen(
              settleFailed({ _tag: "SubmissionFailed", context, error })
            )
          ),
        onSuccess: ({ context: reconciled, ended }) =>
          releaseReconciled(context, reconciled).pipe(
            Effect.andThen(
              ended === null
                ? continueFrom(reconciled)
                : endExternal(reconciled, ended)
            )
          ),
      });

    /**
     * Awaits the host's answer to the registered External Request: its hash
     * is confirmed like any other; a request it ended ends the action.
     * Approval alone, a failed lookup or a lost request only keep waiting.
     */
    const awaitExternal = (
      context: TransactionWorkflowContext
    ): Effect.Effect<void> =>
      runStage({
        active: { _tag: "AwaitingExternal", context },
        operation: awaitExternalOutcome(context, (progress) =>
          SubscriptionRef.update(stateRef, (state) =>
            state._tag === "AwaitingExternal"
              ? {
                  ...state,
                  context: withExternalProgress(state.context, progress),
                }
              : state
          )
        ),
        onFailure: Effect.die,
        onSuccess: (receipt) => {
          const settled = settleExternalRequest(context, receipt);
          if (settled === null) {
            return Effect.die(
              new TransactionWorkflowInvariantError({
                message: "An External Request settled with no outcome.",
                workflowId: getTransactionWorkflowId(context.domain),
              })
            );
          }
          return settled._tag === "Broadcast"
            ? trackHostBroadcast(settled.context).pipe(
                Effect.andThen(run({ _tag: "Confirm" }, settled.context))
              )
            : endExternal(context, settled.outcome);
        },
      });

    const confirm = (
      context: TransactionWorkflowContext
    ): Effect.Effect<void> =>
      Ref.make(context).pipe(
        Effect.flatMap((latestContextRef) =>
          runStage({
            active: { _tag: "Confirming", context },
            operation: confirmCurrent({
              context,
              input,
              latestContextRef,
              ledger,
            }),
            onFailure: (error) =>
              Ref.get(latestContextRef).pipe(
                Effect.flatMap((latestContext) =>
                  settleFailed({
                    _tag: "ConfirmationFailed",
                    context: latestContext,
                    error,
                  })
                )
              ),
            onSuccess: ({ context: confirmed }) =>
              resourcesChanged.pipe(Effect.andThen(continueFrom(confirmed))),
          })
        )
      );

    const advance = (
      context: TransactionWorkflowContext,
      reconcile: boolean
    ): Effect.Effect<void> =>
      runStage({
        active: { _tag: "Advancing", context },
        operation: advanceBatch({
          context,
          expectedOwner: input.walletScope,
          reconcile,
        }),
        onFailure: (error) =>
          settleFailed({ _tag: "AdvanceFailed", context, error }),
        onSuccess: (advanced) =>
          Match.valueTags(advanced, {
            // An instant exit finalizes its confirmed unwrap before completing.
            Complete: (result) =>
              input._tag === "Confidential" &&
              input.finalizeUnwrap &&
              !result.context.finalize?.done
                ? resourcesChanged.pipe(
                    Effect.andThen(
                      run(
                        { _tag: "Prepare" },
                        {
                          ...result.context,
                          finalize: {
                            done: false,
                            position: result.context.batches.reduce(
                              (count, batch) =>
                                count + batch.transactions.length,
                              0
                            ),
                          },
                        }
                      )
                    )
                  )
                : run({ _tag: "Complete" }, result.context).pipe(
                    Effect.andThen(resourcesChanged)
                  ),
            Continue: (result) => continueFrom(result.context),
          }),
      });

    /** Runs `stage` on `context`; the stage runs whatever follows it. */
    const run = (
      stage: TransactionWorkflowStage | null,
      context: TransactionWorkflowContext
    ): Effect.Effect<void> => {
      if (!stage) return Effect.void;

      switch (stage._tag) {
        case "Prepare":
          return prepare(context);
        case "Sign":
          return sign(context);
        case "Submit":
          return submit(context);
        case "Reconcile":
          return reconcile(context, stage.refused);
        case "AwaitExternal":
          return awaitExternal(context);
        case "Confirm":
          return confirm(context);
        case "Advance":
          return advance(context, stage.reconcile);
        case "Complete":
          return SubscriptionRef.set(stateRef, { _tag: "Completed", context });
      }
    };

    const continueFrom = (context: TransactionWorkflowContext) =>
      run(
        getNextTransactionWorkflowStage({ _tag: "Continue", context }),
        context
      );

    const start = SubscriptionRef.get(stateRef).pipe(
      Effect.flatMap((state) =>
        run(
          getNextTransactionWorkflowStage({ _tag: "Start", state }),
          state.context
        )
      )
    );

    // A Retry answers the failure it saw; a later failure needs its own.
    const commands = Queue.take(queue).pipe(
      Effect.flatMap((retried) =>
        SubscriptionRef.get(stateRef).pipe(
          Effect.flatMap((state) =>
            state === retried
              ? run(
                  getNextTransactionWorkflowStage({ _tag: "Retry", state }),
                  state.context
                )
              : Effect.void
          )
        )
      ),
      Effect.forever
    );

    return start.pipe(Effect.andThen(commands));
  };
});
