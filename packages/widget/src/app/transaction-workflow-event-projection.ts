import { Cause, Effect, Match, Schedule, Stream } from "effect";
import { Reactivity } from "effect/reactivity";

import { isBorrowNetwork } from "../domain/borrow/network.ts";
import {
  sameWalletScopeOwner,
  type WalletScopeOwnerKey,
} from "../domain/wallet/wallet-scope.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../services/events/widget-domain-events.ts";
import { resourceInvalidationKeys } from "../services/resource-invalidation.ts";
import { WalletService } from "../services/wallet/wallet-service.ts";
import type { NormalizedWalletState } from "../services/wallet/wallet-state.ts";

/**
 * Facts after which wallet-owned resources may differ: a workflow's
 * confirmations and settlement while it is open, its disposal, a Held Hash
 * registered after it, and a change of the owner's External Transaction
 * Requests.
 */
type TransactionWorkflowResourceEvent = Extract<
  WidgetDomainEvent,
  {
    readonly _tag:
      | "ExternalRequestsChanged"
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

/** Only Yield Actions have External Transaction Requests. */
const changesYield = (event: TransactionWorkflowResourceEvent) =>
  event._tag === "ExternalRequestsChanged" || event.workflowKind === "Yield";

const keysFor = (
  request: TransactionWorkflowResourceInvalidation
): ReadonlyArray<unknown> => {
  const owner = request.event.owner;
  return Match.valueTags(request, {
    Immediate: ({ event }) => {
      if (changesYield(event)) {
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
      if (changesYield(event)) {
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
  connection: NormalizedWalletState,
  owner: WalletScopeOwnerKey
) =>
  connection.status === "connected" && sameWalletScopeOwner(connection, owner);

/**
 * Refreshes what a Transaction Workflow or an External Transaction Request
 * changed: on each confirmation, when a workflow ends, when a Held Hash is
 * registered and when the owner's requests change, the owner's balances, positions and activity at
 * once, then a few rounds of reconciliation while that owner stays
 * connected. The Wallet Scope runs it as a Subscription.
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
          event._tag === "ExternalRequestsChanged" ||
          event._tag === "TransactionWorkflowEnded" ||
          event._tag === "TransactionWorkflowResourcesChanged"
      ),
      Stream.tap((event) => invalidate({ _tag: "Immediate", event })),
      Stream.filterEffect((event) =>
        wallet.state.pipe(
          Effect.map((connection) =>
            isCurrentWalletScopeOwner(connection, event.owner)
          ),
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
                (connection) =>
                  !isCurrentWalletScopeOwner(connection, event.owner)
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
