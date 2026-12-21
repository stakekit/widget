import { Effect, Match, Queue, Ref, SubscriptionRef } from "effect";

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
  settleExternalRequest,
  withExternalProgress,
} from "./external-request.ts";
import type { HeldHashRegistration } from "./held-hash-registration.ts";
import {
  getNextTransactionWorkflowStage,
  getTransactionWorkflowId,
  isAwaitingExternalRequest,
  makeExternalRequestEndedError,
  type TransactionWorkflowStage,
  updateCurrentTransactionWorkflowTransaction,
} from "./model.ts";
import { makePrepareAction } from "./preparation.ts";
import { makePrepareAndSign, withSignedTransaction } from "./signing.ts";
import {
  findTransaction,
  getCurrentTransactionWorkflowBatch,
  getCurrentTransactionWorkflowTransaction,
  isFinalizePending,
  type TransactionWorkflowContext,
  type TransactionWorkflowState,
} from "./state.ts";
import { makeSubmitCurrent } from "./submission.ts";

export const makeTransactionWorkflowProcessor = Effect.fn(
  "makeTransactionWorkflowProcessor"
)(function* (heldHashes: HeldHashRegistration) {
  const advanceBatch = yield* makeAdvanceBatch;
  const awaitExternalOutcome = yield* makeAwaitExternalOutcome;
  const checkApproval = yield* makeCheckApproval;
  const checkNextStep = yield* makeCheckNextStep;
  const confirmCurrent = yield* makeConfirmCurrent;
  const { finalizeUnwrap, prepareAction } = yield* makePrepareAction;
  const prepareAndSign = yield* makePrepareAndSign(heldHashes);
  const submitCurrent = yield* makeSubmitCurrent;

  return ({
    input,
    queue,
    resourcesChanged,
    stateRef,
  }: {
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
            | "ExternalEnded";
        }
      >
    ) =>
      SubscriptionRef.set(stateRef, state).pipe(
        Effect.andThen(
          findTransaction(
            state.context,
            (transaction) => transaction.meta.done
          ) ||
            (state.context.domain._tag === "Borrow" &&
              state.context.domain.action.transactions.some(
                (transaction) => transaction.status === "CONFIRMED"
              ))
            ? resourcesChanged
            : Effect.void
        )
      );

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

    const sign = (context: TransactionWorkflowContext): Effect.Effect<void> =>
      runStage({
        active: { _tag: "Signing", context },
        operation: checkNextStep({
          context,
          continuation: input._tag === "Yield" && input.continuation === true,
          expectedOwner: input.walletScope,
        }).pipe(
          Effect.flatMap(
            (
              next
            ): Effect.Effect<
              | {
                  readonly _tag: "Await";
                  readonly context: TransactionWorkflowContext;
                }
              | {
                  readonly _tag: "Continue";
                  readonly context: TransactionWorkflowContext;
                }
              | {
                  readonly _tag: "Signed";
                  readonly signed: TransactionWorkflowContext;
                },
              TransactionSignError
            > =>
              next._tag === "Await"
                ? Effect.succeed(next)
                : checkApproval(context).pipe(
                    Effect.filterOrElse(
                      (check) => check._tag === "Continue",
                      () =>
                        prepareAndSign({
                          context,
                          expectedOwner: input.walletScope,
                          ledger,
                          // The wallet's answer is the workflow's at once: a
                          // workflow ending before Submitting still holds a
                          // broadcast hash or External Request to register.
                          recordSigned: (signed) =>
                            SubscriptionRef.update(stateRef, (state) => ({
                              ...state,
                              context: withSignedTransaction(
                                state.context,
                                signed
                              ),
                            })),
                        }).pipe(
                          Effect.map(
                            (signed) => ({ _tag: "Signed", signed }) as const
                          )
                        )
                    )
                  )
          )
        ),
        onFailure: (error) =>
          SubscriptionRef.set(stateRef, {
            _tag: "SignFailed",
            context: updateCurrentTransactionWorkflowTransaction({
              context,
              update: (current) => ({
                ...current,
                meta: {
                  ...current.meta,
                  confirmationError: null,
                  signError: error,
                },
              }),
            }),
            error,
          }),
        onSuccess: (result) => {
          // An approval that was skipped, or now resets first, moves on.
          if (result._tag === "Continue") return continueFrom(result.context);
          // Another session already handed this step to the host.
          if (result._tag === "Await") {
            return run({ _tag: "AwaitExternal" }, result.context);
          }
          const { signed } = result;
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

          return run({ _tag: "Submit" }, signed);
        },
      });

    const submit = (context: TransactionWorkflowContext): Effect.Effect<void> =>
      runStage({
        active: { _tag: "Submitting", context },
        operation: submitCurrent({ context, ledger }),
        onFailure: (error) =>
          SubscriptionRef.set(stateRef, {
            _tag: "SubmissionFailed",
            context,
            error,
          }),
        onSuccess: ({ context: submitted }) => {
          const current = getCurrentTransactionWorkflowTransaction(submitted);
          return run(
            current && isAwaitingExternalRequest(current)
              ? { _tag: "AwaitExternal" }
              : { _tag: "Confirm" },
            submitted
          );
        },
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
            ? run({ _tag: "Confirm" }, settled.context)
            : settleFailed({
                _tag: "ExternalEnded",
                context,
                error: makeExternalRequestEndedError(context, settled.outcome),
              });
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
                    context: updateCurrentTransactionWorkflowTransaction({
                      context: latestContext,
                      update: (current) => ({
                        ...current,
                        meta: { ...current.meta, confirmationError: error },
                      }),
                    }),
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
        operation: advanceBatch({ context, reconcile }),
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
