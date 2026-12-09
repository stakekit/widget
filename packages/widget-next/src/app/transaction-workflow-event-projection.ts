import { Cause, Effect, Match, Schedule, Stream } from "effect";
import { Reactivity } from "effect/reactivity";

import { isBorrowNetwork } from "#legacy/domain/borrow/network.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwnerKey,
} from "#legacy/domain/wallet/wallet-scope.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "#legacy/services/events/widget-domain-events.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";
import { WalletService } from "#legacy/services/wallet/wallet-service.ts";
import type { WalletState } from "#legacy/services/wallet/wallet-state.ts";

/**
 * Workflow facts after which wallet-owned resources may differ on-chain:
 * confirmations and settlement while the workflow is open, and disposal.
 */
type TransactionWorkflowResourceEvent = Extract<
  WidgetDomainEvent,
  {
    readonly _tag:
      | "TransactionWorkflowEnded"
      | "TransactionWorkflowResourcesChanged";
  }
>;

type TransactionWorkflowResourceInvalidation =
  | {
      readonly _tag: "Immediate";
      readonly event: TransactionWorkflowResourceEvent;
    }
  | {
      readonly _tag: "Reconciliation";
      readonly event: TransactionWorkflowResourceEvent;
    };

const keysFor = (
  request: TransactionWorkflowResourceInvalidation
): ReadonlyArray<unknown> => {
  const owner = request.event.owner;
  return Match.valueTags(request, {
    Immediate: ({ event }) => {
      if (event.workflowKind === "Yield") {
        return [
          ...resourceInvalidationKeys.walletBalances(owner),
          ...resourceInvalidationKeys.yieldPositions(owner),
          ...resourceInvalidationKeys.singleYieldBalances(owner),
          ...resourceInvalidationKeys.activity(owner),
        ];
      }

      return [
        ...resourceInvalidationKeys.walletBalances(owner),
        ...(isBorrowNetwork(owner.network)
          ? [
              ...resourceInvalidationKeys.borrowPositions(owner),
              ...resourceInvalidationKeys.borrowMarkets(owner.network),
            ]
          : []),
        ...resourceInvalidationKeys.activity(owner),
      ];
    },
    Reconciliation: ({ event }) => {
      if (event.workflowKind === "Yield") {
        return [
          ...resourceInvalidationKeys.walletBalances(owner),
          ...resourceInvalidationKeys.yieldPositions(owner),
          ...resourceInvalidationKeys.singleYieldBalances(owner),
        ];
      }

      return [
        ...resourceInvalidationKeys.walletBalances(owner),
        ...(isBorrowNetwork(owner.network)
          ? resourceInvalidationKeys.borrowPositions(owner)
          : []),
      ];
    },
  });
};

const RECONCILIATION_ROUND_COUNT = 4;
const RECONCILIATION_SCHEDULE = Schedule.spaced("10 seconds");

const isCurrentWalletScopeOwner = (
  state: WalletState,
  owner: WalletScopeOwnerKey
) =>
  state.connection.status === "connected" &&
  sameWalletScopeOwner(state.connection, owner);

/**
 * Refreshes what a Transaction Workflow changed on-chain (copied from the old
 * package's `app/runtime`): on each confirmation and when a workflow ends,
 * the owner's balances, positions and activity at once, then a few rounds of
 * reconciliation while that owner stays connected. The Wallet Scope runs it
 * as a Subscription.
 */
export const transactionWorkflowResourceEventProjection = Stream.unwrap(
  Effect.gen(function* () {
    const domainEvents = yield* WidgetDomainEvents;
    const reactivity = yield* Reactivity.Reactivity;
    const wallet = yield* WalletService;

    const reportCause = <E>(cause: Cause.Cause<E>) =>
      Cause.hasInterruptsOnly(cause)
        ? Effect.failCause(cause)
        : Effect.logError(
            "Transaction Workflow resource projection failed.",
            cause
          );

    const invalidate = (request: TransactionWorkflowResourceInvalidation) =>
      reactivity
        .withBatch(reactivity.invalidate(keysFor(request)))
        .pipe(Effect.catchCause(reportCause));

    return domainEvents.events.pipe(
      Stream.filter(
        (event): event is TransactionWorkflowResourceEvent =>
          event._tag === "TransactionWorkflowEnded" ||
          event._tag === "TransactionWorkflowResourcesChanged"
      ),
      Stream.tap((event) => invalidate({ _tag: "Immediate", event })),
      Stream.filterEffect((event) =>
        wallet.state.pipe(
          Effect.map((state) => isCurrentWalletScopeOwner(state, event.owner)),
          Effect.catchCause((cause) =>
            reportCause(cause).pipe(Effect.as(false))
          )
        )
      ),
      Stream.switchMap((event) =>
        Stream.fromSchedule(RECONCILIATION_SCHEDULE).pipe(
          Stream.take(RECONCILIATION_ROUND_COUNT),
          Stream.mapEffect(() => invalidate({ _tag: "Reconciliation", event })),
          Stream.interruptWhen(
            wallet.states.pipe(
              Stream.filter(
                (state) => !isCurrentWalletScopeOwner(state, event.owner)
              ),
              Stream.take(1),
              Stream.runDrain,
              Effect.catchCause(reportCause)
            )
          )
        )
      )
    );
  })
);
