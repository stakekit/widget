import { Context, Effect, Layer, PubSub, Stream } from "effect";

import type { WalletScopeOwnerKey } from "../../domain/wallet/wallet-scope.ts";

export type WidgetDomainEvent =
  | Readonly<{
      readonly _tag: "TransactionWorkflowStarted";
      readonly owner: WalletScopeOwnerKey;
    }>
  | Readonly<{
      readonly _tag: "TransactionWorkflowEnded";
      readonly owner: WalletScopeOwnerKey;
      readonly workflowKind: "Borrow" | "Yield";
    }>
  /**
   * What a workflow of `owner` changed can be read now: a transaction
   * confirmed or the action settled (completed, or failed after confirming at
   * least one transaction) while it is still open, or a Held Hash was
   * registered after it ended.
   */
  | Readonly<{
      readonly _tag: "TransactionWorkflowResourcesChanged";
      readonly owner: WalletScopeOwnerKey;
      readonly workflowKind: "Borrow" | "Yield";
    }>
  /**
   * What Yield lists of `owner`'s External Transaction Requests changed, or
   * the chain confirmed or failed one that was broadcast.
   */
  | Readonly<{
      readonly _tag: "ExternalRequestsChanged";
      readonly owner: WalletScopeOwnerKey;
    }>;

type WidgetDomainEventsApi = Readonly<{
  readonly events: Stream.Stream<WidgetDomainEvent>;
  readonly publish: (event: WidgetDomainEvent) => Effect.Effect<void>;
}>;

export class WidgetDomainEvents extends Context.Service<
  WidgetDomainEvents,
  WidgetDomainEventsApi
>()(
  "@stakekit/widget/services/events/widget-domain-events/WidgetDomainEvents"
) {
  static readonly layer = Layer.effect(
    WidgetDomainEvents,
    Effect.gen(function* () {
      const pubsub = yield* PubSub.unbounded<WidgetDomainEvent>();
      yield* Effect.addFinalizer(() => PubSub.shutdown(pubsub));

      const publish = Effect.fn("WidgetDomainEvents.publish")(function* (
        event: WidgetDomainEvent
      ) {
        yield* PubSub.publish(pubsub, event);
      });

      return WidgetDomainEvents.of({
        events: Stream.fromPubSub(pubsub),
        publish,
      });
    })
  );
}
