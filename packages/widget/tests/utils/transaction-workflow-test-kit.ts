import { Effect, Layer, PubSub, Ref, Stream } from "effect";

import type {
  SKUntrackedExternalRequest,
  SKWallet,
} from "../../src/public-api/types";
import {
  type BorrowOperations,
  YieldOperations,
} from "../../src/services/api/operations";
import type { YieldResourceSource } from "../../src/services/api/resource-sources";
import { WidgetConfigService } from "../../src/services/config/widget-config";
import {
  type WidgetDomainEvent,
  WidgetDomainEvents,
} from "../../src/services/events/widget-domain-events";
import { EvmRpc } from "../../src/services/evm-rpc/evm-rpc";
import { ExternalRequests } from "../../src/services/external-requests/external-requests";
import { TransactionWorkflowService } from "../../src/services/transaction-workflow/transaction-workflow-service";
import { WalletService } from "../../src/services/wallet/wallet-service";
import type { WalletState } from "../../src/services/wallet/wallet-state";
import type { ZamaService } from "../../src/services/zama/zama-service";
import { borrowOperationsLayer } from "./services/borrow-operations";
import { yieldResourceSourceLayer } from "./services/resource-sources";
import {
  makeTestTracking,
  type TestTrackingOptions,
} from "./services/tracking-service";
import {
  makeTestWallet,
  type TestWalletBehaviorOptions,
} from "./services/wallet-service";
import { makeTestZamaLayer } from "./services/zama-service";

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
          readonly initialWalletState: WalletState;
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

/** The workflow's own reads, reconciliation and host wallet, never a view's sources. */
export const workflowRequestLayers = ({
  externalRequests,
  onUntracked = () => {},
  yieldResources,
}: Pick<
  TransactionWorkflowTestKitBehavior,
  "externalRequests" | "yieldResources"
> &
  Readonly<{
    onUntracked?: NonNullable<SKWallet["onExternalRequestUntracked"]>;
  }> = {}) =>
  Layer.mergeAll(
    WidgetConfigService.layer(
      {
        apiKey: "test-api-key",
        variant: "default",
        externalProviders: {
          type: "generic",
          currentAddress: "",
          provider: {
            onExternalRequestUntracked: onUntracked,
            sendTransaction: async () => ({ type: "cancelled" }),
            signMessage: async () => ({ type: "cancelled" }),
            switchChain: async () => {},
          },
        },
      },
      {}
    ).pipe(Layer.orDie),
    Layer.succeed(
      ExternalRequests,
      externalRequests ??
        ExternalRequests.of({
          awaitOutcome: () =>
            unexpectedWorkflowCall("ExternalRequests.awaitOutcome"),
          enabled: Effect.succeed(false),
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
  const untracked: Array<SKUntrackedExternalRequest> = [];
  const tracking = yield* makeTestTracking(options.tracking);
  const wallet = yield* Effect.gen(function* () {
    if (options.walletService) {
      return {
        layer: Layer.succeed(WalletService, options.walletService),
        service: options.walletService,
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
    layer: Layer.merge(
      dependencies,
      TransactionWorkflowService.layer.pipe(
        Layer.provide([
          dependencies,
          workflowRequestLayers({
            ...(options.externalRequests && {
              externalRequests: options.externalRequests,
            }),
            ...(options.yieldResources && {
              yieldResources: options.yieldResources,
            }),
            onUntracked: (request) => {
              untracked.push(request);
            },
          }),
        ])
      )
    ),
    /** The requests the host wallet was told Yield won't track. */
    untracked: () => [...untracked],
    tracking,
    wallet,
  } as const;
});
