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

import { walletScopeOwnerKey } from "../../domain/wallet/wallet-scope";
import { WidgetDomainEvents } from "../events/widget-domain-events";
import { makeHeldHashRegistration } from "./internal/held-hash-registration";
import {
  getNextTransactionWorkflowStage,
  initializeTransactionWorkflow,
  validateTransactionWorkflowInput,
} from "./internal/model";
import { makeTransactionWorkflowProcessor } from "./internal/processor";
import {
  isTransactionWorkflowLeaveGuarded,
  type TransactionWorkflowCommand,
  type TransactionWorkflowInput,
  type TransactionWorkflowInputError,
  type TransactionWorkflowState,
} from "./transaction-workflow-model";

export type TransactionWorkflowHandle = {
  readonly dispatch: (
    command: TransactionWorkflowCommand
  ) => Effect.Effect<void>;
  readonly states: Stream.Stream<TransactionWorkflowState>;
};

export class TransactionWorkflowService extends Context.Service<TransactionWorkflowService>()(
  "@stakekit/widget/services/transaction-workflow/transaction-workflow-service/TransactionWorkflowService",
  {
    make: Effect.gen(function* () {
      const heldHashes = yield* makeHeldHashRegistration;
      const process = yield* makeTransactionWorkflowProcessor(heldHashes);
      const events = yield* WidgetDomainEvents;
      // The live workflows that are leave-guarded now.
      const leaveGuarded = yield* SubscriptionRef.make<ReadonlySet<object>>(
        new Set()
      );
      const setLeaveGuarded = (workflow: object, guarded: boolean) =>
        SubscriptionRef.update(leaveGuarded, (current) => {
          const next = new Set(current);
          if (guarded) next.add(workflow);
          else next.delete(workflow);
          return next;
        });

      const make = Effect.fn("TransactionWorkflowService.make")(function* (
        input: TransactionWorkflowInput
      ): Effect.fn.Return<
        TransactionWorkflowHandle,
        TransactionWorkflowInputError,
        Scope.Scope
      > {
        const inputError = validateTransactionWorkflowInput(input);
        if (inputError) return yield* inputError;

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
        // is interrupted and reads the state the workflow was left in.
        yield* Effect.addFinalizer(() =>
          SubscriptionRef.get(stateRef).pipe(
            Effect.flatMap((state) =>
              heldHashes.registerHeldState(owner, state)
            )
          )
        );

        // Registered before the tracker forks, so it runs after the tracker is
        // interrupted: an ended workflow never stays leave-guarded.
        const workflow = {};
        yield* Effect.addFinalizer(() => setLeaveGuarded(workflow, false));
        yield* SubscriptionRef.changes(stateRef).pipe(
          Stream.map(isTransactionWorkflowLeaveGuarded),
          Stream.changes,
          Stream.runForEach((guarded) => setLeaveGuarded(workflow, guarded)),
          Effect.forkScoped
        );

        yield* process({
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
        leaveGuarded: SubscriptionRef.changes(leaveGuarded).pipe(
          Stream.map((workflows) => workflows.size > 0),
          Stream.changes
        ),
        make,
      };
    }),
  }
) {
  static readonly layer = Layer.effect(
    TransactionWorkflowService,
    TransactionWorkflowService.make
  );
}
