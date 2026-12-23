import {
  Context,
  Effect,
  Layer,
  PubSub,
  Queue,
  Ref,
  type Scope,
  Stream,
  SubscriptionRef,
} from "effect";

import { walletScopeOwnerKey } from "../../domain/wallet/wallet-scope.ts";
import { WidgetDomainEvents } from "../events/widget-domain-events.ts";
import { makeHeldHashRegistration } from "./internal/held-hash-registration.ts";
import {
  getNextTransactionWorkflowStage,
  initializeTransactionWorkflow,
  validateTransactionWorkflowInput,
} from "./internal/model.ts";
import { makeTransactionWorkflowProcessor } from "./internal/processor.ts";
import {
  getCurrentTransactionWorkflowTransaction,
  isTransactionWorkflowLeaveGuarded,
  type TransactionWorkflowState,
} from "./internal/state.ts";
import { makeWalletRequests } from "./internal/wallet-requests.ts";
import type {
  TransactionWorkflowInput,
  TransactionWorkflowInputError,
} from "./transaction-workflow-model.ts";

export type TransactionWorkflowHandle = {
  readonly dispatch: (command: {
    readonly _tag: "Retry";
  }) => Effect.Effect<void>;
  readonly states: Stream.Stream<TransactionWorkflowState>;
};

/** What ending a live workflow now abandons, or can't take back. */
type LiveWorkflow = Readonly<{ leaveGuarded: boolean; requestOpen: boolean }>;

export class TransactionWorkflowService extends Context.Service<TransactionWorkflowService>()(
  "@stakekit/widget/services/transaction-workflow/transaction-workflow-service/TransactionWorkflowService",
  {
    make: Effect.gen(function* () {
      const heldHashes = yield* makeHeldHashRegistration;
      const walletRequests = yield* makeWalletRequests(heldHashes);
      const process = yield* makeTransactionWorkflowProcessor(walletRequests);
      const events = yield* WidgetDomainEvents;
      const live = yield* SubscriptionRef.make<
        ReadonlyMap<object, LiveWorkflow>
      >(new Map());
      const setLive = (workflow: object, now: LiveWorkflow) =>
        SubscriptionRef.update(live, (current) =>
          new Map(current).set(workflow, now)
        );
      const anyLive = (is: (workflow: LiveWorkflow) => boolean) =>
        SubscriptionRef.changes(live).pipe(
          Stream.map((workflows) => [...workflows.values()].some(is)),
          Stream.changes
        );

      const make = Effect.fn("TransactionWorkflowService.make")(function* (
        input: TransactionWorkflowInput
      ): Effect.fn.Return<
        TransactionWorkflowHandle,
        TransactionWorkflowInputError,
        Scope.Scope
      > {
        const inputError = validateTransactionWorkflowInput(input);
        if (inputError) return yield* inputError;

        // Live before anything forks, and the first finalizer registered, so
        // the last to run: whatever could mark it leave-guarded has ended.
        const workflow = {};
        yield* Effect.acquireRelease(
          setLive(workflow, { leaveGuarded: false, requestOpen: false }),
          () =>
            SubscriptionRef.update(live, (current) => {
              const next = new Map(current);
              next.delete(workflow);
              return next;
            })
        );

        const queue = yield* Queue.dropping<TransactionWorkflowState>(16);
        const stateRef = yield* SubscriptionRef.make(
          initializeTransactionWorkflow(
            input,
            input._tag === "Confidential"
              ? yield* Ref.get(input.ledger)
              : new Map()
          )
        );
        yield* Effect.addFinalizer(() =>
          Effect.all(
            [Queue.shutdown(queue), PubSub.shutdown(stateRef.pubsub)],
            {
              concurrency: "unbounded",
              discard: true,
            }
          )
        );

        const owner = walletScopeOwnerKey(input.walletScope);
        // A confidential workflow is a Yield one once prepared.
        const workflowKind = input._tag === "Borrow" ? "Borrow" : "Yield";

        // Registered before the processor forks, so it runs after the processor
        // is interrupted and asks for nothing more.
        const execution = Symbol("TransactionWorkflow execution");
        yield* Effect.addFinalizer(() => walletRequests.release(execution));

        yield* SubscriptionRef.changes(stateRef).pipe(
          Stream.map((state): LiveWorkflow => ({
            leaveGuarded: isTransactionWorkflowLeaveGuarded(state),
            requestOpen:
              getCurrentTransactionWorkflowTransaction(state.context)?.state
                ._tag === "Asked",
          })),
          Stream.changes,
          Stream.runForEach((now) => setLive(workflow, now)),
          Effect.forkScoped
        );

        yield* process({
          execution,
          input,
          queue,
          resourcesChanged: events.publish({
            _tag: "TransactionWorkflowResourcesChanged",
            owner,
            workflowKind,
          }),
          stateRef,
        }).pipe(Effect.forkScoped);

        yield* Effect.addFinalizer(() =>
          events.publish({
            _tag: "TransactionWorkflowEnded",
            owner,
            workflowKind,
          })
        ).pipe(
          Effect.andThen(
            events.publish({
              _tag: "TransactionWorkflowStarted",
              owner,
            })
          ),
          Effect.uninterruptible
        );

        return {
          dispatch: (command) =>
            SubscriptionRef.get(stateRef).pipe(
              Effect.flatMap((state) =>
                getNextTransactionWorkflowStage({ _tag: command._tag, state })
                  ? Queue.offer(queue, state)
                  : Effect.void
              ),
              Effect.asVoid
            ),
          states: SubscriptionRef.changes(stateRef),
        };
      });

      return {
        /** Whether any live workflow is leave-guarded, as that changes. */
        leaveGuarded: anyLive(({ leaveGuarded }) => leaveGuarded),
        /**
         * Whether the wallet of any live workflow could still send what it was
         * asked for, as that changes. Ending the workflow can't take it back.
         */
        requestOpen: anyLive(({ requestOpen }) => requestOpen),
        /** Whether any workflow is live: a flow is on Steps or Complete. */
        live: SubscriptionRef.changes(live).pipe(
          Stream.map((workflows) => workflows.size > 0),
          Stream.changes
        ),
        make,
        /** What became of a Wallet Scope Owner's latest requests to a raw host. */
        walletRequest: walletRequests.statusOf,
      };
    }),
  }
) {
  static readonly layer = Layer.effect(
    TransactionWorkflowService,
    TransactionWorkflowService.make
  );
}
