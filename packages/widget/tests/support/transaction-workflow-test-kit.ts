import { Effect, Layer, PubSub, Ref, Stream } from "effect";

import {
  type BorrowOperations,
  YieldOperations,
} from "../../src/services/api/operations.ts";
import type { YieldResourceSource } from "../../src/services/api/resource-sources.ts";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../../src/services/events/widget-domain-events.ts";
import { EvmRpc } from "../../src/services/evm-rpc/evm-rpc.ts";
import { ExternalRequests } from "../../src/services/external-requests/external-requests.ts";
import { HostEvents } from "../../src/services/host-events/host-events.ts";
import { TransactionWorkflowService } from "../../src/services/transaction-workflow/transaction-workflow-service.ts";
import { WalletService } from "../../src/services/wallet/wallet-service.ts";
import type { NormalizedWalletState } from "../../src/services/wallet/wallet-state.ts";
import type { ZamaService } from "../../src/services/zama/zama-service.ts";
import { yieldResourceSourceLayer } from "./queries.ts";
import { borrowOperationsLayer } from "./services/borrow-operations.ts";
import {
  makeTestTracking,
  type TestTrackingOptions,
} from "./services/tracking-service.ts";
import {
  makeTestWallet,
  type TestWalletBehaviorOptions,
} from "./services/wallet-service.ts";
import { makeTestZamaLayer } from "./services/zama-service.ts";

type TransactionWorkflowTestKitBehavior = Readonly<{
  readonly borrow?: Partial<BorrowOperations["Service"]>;
  readonly evmRpc?: Partial<EvmRpc["Service"]>;
  /** The shared reconciliation an External Request is awaited through. */
  readonly externalRequests?: ExternalRequests["Service"];
  /** Yield reads, such as the action read again before its next step. */
  readonly yieldResources?: Partial<YieldResourceSource["Service"]>;
  readonly tracking?: TestTrackingOptions;
  readonly yieldOperations?: Partial<YieldOperations["Service"]>;
  readonly zama?: Partial<ZamaService["Service"]>;
}>;

export type TransactionWorkflowTestKitOptions =
  TransactionWorkflowTestKitBehavior &
    (
      | Readonly<{
          readonly initialWalletState: NormalizedWalletState;
          readonly wallet?: TestWalletBehaviorOptions;
          readonly walletService?: never;
        }>
      | Readonly<{
          readonly initialWalletState?: never;
          readonly wallet?: never;
          readonly walletService: WalletService["Service"];
        }>
    );

const unexpectedWorkflowCall = <A>(method: string): Effect.Effect<A> =>
  Effect.die(`makeTransactionWorkflowTestKit: unexpected call to ${method}`);

/** The workflow's own reads, reconciliation and host sink, never a view's query sources. */
export const workflowRequestLayers = ({
  externalRequests,
  onHostEvent = () => {},
  yieldResources,
}: Pick<
  TransactionWorkflowTestKitBehavior,
  "externalRequests" | "yieldResources"
> &
  Readonly<{
    onHostEvent?: (event: { type: string; detail: unknown }) => void;
  }> = {}) =>
  Layer.mergeAll(
    Layer.succeed(
      HostEvents,
      HostEvents.of({
        dispatch: (type, detail) =>
          Effect.sync(() => {
            onHostEvent({ type, detail });
            return true;
          }),
      })
    ),
    Layer.succeed(
      ExternalRequests,
      externalRequests ??
        ExternalRequests.of({
          awaitOutcome: () =>
            unexpectedWorkflowCall("ExternalRequests.awaitOutcome"),
          refresh: unexpectedWorkflowCall("ExternalRequests.refresh"),
          snapshots: () =>
            Stream.fromEffect(
              unexpectedWorkflowCall("ExternalRequests.snapshots")
            ),
        })
    ),
    yieldResourceSourceLayer(yieldResources ?? {})
  );

export const makeTestDomainEvents = Effect.fn("makeTestDomainEvents")(
  function* () {
    const publishedEvents = yield* Ref.make<ReadonlyArray<WidgetDomainEvent>>(
      []
    );
    const pubsub = yield* PubSub.unbounded<WidgetDomainEvent>();
    yield* Effect.addFinalizer(() => PubSub.shutdown(pubsub));
    const service = WidgetDomainEvents.of({
      events: Stream.fromPubSub(pubsub),
      publish: (event) =>
        Ref.update(publishedEvents, (current) => [...current, event]).pipe(
          Effect.andThen(PubSub.publish(pubsub, event)),
          Effect.asVoid
        ),
    });

    return {
      layer: Layer.succeed(WidgetDomainEvents, service),
      publishedEvents: Ref.get(publishedEvents),
      service,
    } as const;
  }
);

export const makeTransactionWorkflowTestKit = Effect.fn(
  "makeTransactionWorkflowTestKit"
)(function* (options: TransactionWorkflowTestKitOptions) {
  const events = yield* makeTestDomainEvents();
  const hostEvents: Array<{ type: string; detail: unknown }> = [];
  const tracking = yield* makeTestTracking(options.tracking);
  const wallet = yield* Effect.gen(function* () {
    if (options.walletService) {
      return {
        layer: Layer.succeed(WalletService, options.walletService),
        service: options.walletService,
        setState: () =>
          unexpectedWorkflowCall<void>(
            "setState of a wallet service it was given"
          ),
        walletState: options.walletService.state,
      } as const;
    }
    return yield* makeTestWallet({
      ...options.wallet,
      initialState: options.initialWalletState,
    });
  });
  const dependencies = Layer.mergeAll(
    borrowOperationsLayer(options.borrow),
    Layer.succeed(
      EvmRpc,
      EvmRpc.of({
        awaitOutcome: () => unexpectedWorkflowCall("EvmRpc.awaitOutcome"),
        broadcast: () => unexpectedWorkflowCall("EvmRpc.broadcast"),
        estimateFee: () => unexpectedWorkflowCall("EvmRpc.estimateFee"),
        explorerUrl: () => null,
        findSender: () => Effect.succeed(null),
        prepare: () => unexpectedWorkflowCall("EvmRpc.prepare"),
        readAllowance: () => unexpectedWorkflowCall("EvmRpc.readAllowance"),
        ...options.evmRpc,
      })
    ),
    makeTestZamaLayer(options.zama),
    events.layer,
    tracking.layer,
    wallet.layer,
    Layer.succeed(
      YieldOperations,
      YieldOperations.of({
        getTransactionStatus: () =>
          unexpectedWorkflowCall("YieldOperations.getTransactionStatus"),
        getYieldBalances: () =>
          unexpectedWorkflowCall("YieldOperations.getYieldBalances"),
        previewAction: () =>
          unexpectedWorkflowCall("YieldOperations.previewAction"),
        reportExternalTransaction: () =>
          unexpectedWorkflowCall("YieldOperations.reportExternalTransaction"),
        submitSignedTransaction: () =>
          unexpectedWorkflowCall("YieldOperations.submitSignedTransaction"),
        submitTransactionHash: () =>
          unexpectedWorkflowCall("YieldOperations.submitTransactionHash"),
        submitTransactionHashInBackground: () =>
          unexpectedWorkflowCall(
            "YieldOperations.submitTransactionHashInBackground"
          ),
        ...options.yieldOperations,
      })
    )
  );

  return {
    events,
    /** What the host was told, in dispatch order. */
    hostEvents: () => [...hostEvents],
    layer: Layer.merge(
      dependencies,
      TransactionWorkflowService.layer.pipe(
        Layer.provide([
          dependencies,
          workflowRequestLayers({
            ...options,
            onHostEvent: (event) => {
              hostEvents.push(event);
            },
          }),
        ])
      )
    ),
    tracking,
    wallet,
  } as const;
});
