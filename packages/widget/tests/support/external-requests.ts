import { Effect, Fiber, Layer, Option, Stream, SubscriptionRef } from "effect";
import type { Duration } from "effect";
import { Query } from "effect/ui";
import { mainnet } from "viem/chains";

import type { YieldAction } from "../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../src/domain/earn/external-request.ts";
import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import {
  WalletScopeKey,
  walletScopeOwnerKey,
} from "../../src/domain/wallet/wallet-scope.ts";
import type { SKWallet } from "../../src/public-api/types.ts";
import { PendingExternalRequests } from "../../src/queries/pending-external-requests/pending-external-requests.ts";
import type { YieldOperations } from "../../src/services/api/operations.ts";
import { WidgetConfigService } from "../../src/services/config/widget-config.ts";
import {
  ExternalRequests,
  type ExternalRequestsSnapshot,
} from "../../src/services/external-requests/external-requests.ts";
import { PageVisibility } from "../../src/services/external-requests/page-visibility.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../fixtures/index.ts";
import { makeConnectedWalletState } from "../fixtures/wallet-state.ts";
import { advance, unreachable, yieldResourceSourceLayer } from "./queries.ts";
import { makeTransactionWorkflowTestKit } from "./transaction-workflow-test-kit.ts";
import { getTestWidgetConfig, widgetConfigLayer } from "./widget-config.ts";

/**
 * PendingExternalRequests following `snapshot` for every owner, for the
 * views that read it; its `state` lets a test reconcile another snapshot.
 */
export const pendingExternalRequestsStub = Effect.fn(
  "pendingExternalRequestsStub"
)(function* (
  snapshot: ExternalRequestsSnapshot = { actions: [], progress: new Map() }
) {
  const state = yield* SubscriptionRef.make(snapshot);
  const layer = PendingExternalRequests.toLayer(() =>
    SubscriptionRef.changes(state)
  );
  return { state, layer } as const;
});

const scope = new WalletScopeKey({
  address: WalletAddress.make("0x0000000000000000000000000000000000000001"),
  network: "ethereum",
});

/** The Wallet Scope Owner `externalRequestsKit` connects. */
export const requestsOwner = walletScopeOwnerKey(scope);

/** An action of `requestsOwner` whose transaction `tx-<id>` the host holds as `<id>`. */
export const heldAction = (externalId: string) =>
  yieldApiActionFixture({
    id: `action-${externalId}`,
    address: requestsOwner.address,
    transactions: [
      yieldApiTransactionFixture({
        id: `tx-${externalId}`,
        external: ExternalRequest.cases.Pending.make({ id: externalId }),
      }),
    ],
  });

type GetTransactionStatus = NonNullable<SKWallet["getTransactionStatus"]>;

const hostConfiguration = (getTransactionStatus: GetTransactionStatus | null) =>
  ({
    apiKey: "test-key",
    variant: "default",
    externalProviders: {
      type: "generic",
      currentAddress: requestsOwner.address,
      currentChain: mainnet.id,
      provider: {
        ...(getTransactionStatus && { getTransactionStatus }),
        switchChain: async () => {},
        signMessage: async () => ({ type: "cancelled" }) as const,
        sendTransaction: async () => ({ type: "cancelled" }) as const,
      },
    },
  }) as const;

/** The real ExternalRequests service for `requestsOwner`'s host wallet. */
export const externalRequestsKit = Effect.fn("externalRequestsKit")(function* ({
  actions,
  getTransactionStatus,
  yieldOperations = {},
}: {
  /** What Yield lists; null while it can't be reached. */
  readonly actions: () => ReadonlyArray<YieldAction> | null;
  /** Null for a host wallet that does not track its requests. */
  readonly getTransactionStatus: GetTransactionStatus | null;
  readonly yieldOperations?: Partial<YieldOperations["Service"]>;
}) {
  const visibility = Query.makeSignal();
  const wallet = makeConnectedWalletState(scope);
  const kit = yield* makeTransactionWorkflowTestKit({
    initialWalletState: {
      ...wallet,
      connection: { ...wallet.connection, chain: mainnet },
    },
    yieldOperations,
  });
  return {
    layer: ExternalRequests.layer.pipe(
      Layer.provideMerge([
        kit.layer,
        yieldResourceSourceLayer({
          listActivity: () =>
            Effect.suspend(() => {
              const items = actions();
              return items === null
                ? Effect.fail(unreachable("yield-activity"))
                : Effect.succeed({
                    items,
                    total: items.length,
                    offset: 0,
                    limit: 50,
                  });
            }),
        }),
        widgetConfigLayer(hostConfiguration(getTransactionStatus)),
        Layer.succeed(PageVisibility, visibility),
      ])
    ),
    events: kit.events.publishedEvents,
    setVisible: visibility.set,
  } as const;
});

/** The host page swaps its wallet's provider; the connected owner stays. */
export const replaceProvider = (getTransactionStatus: GetTransactionStatus) =>
  WidgetConfigService.use((config) =>
    config.apply(getTestWidgetConfig(hostConfiguration(getTransactionStatus)))
  );

const snapshots = Stream.unwrap(
  ExternalRequests.useSync((requests) => requests.snapshots(requestsOwner))
);

/** What the service holds now for `requestsOwner`. */
export const currentSnapshot = snapshots.pipe(
  Stream.runHead,
  Effect.map(Option.getOrNull)
);

/** Waits for the first read, however long the layers take to start. */
export const firstRead = snapshots.pipe(
  Stream.filter((snapshot) => snapshot !== null),
  Stream.runHead,
  Effect.map(Option.getOrThrow)
);

/** Runs `effect` and waits for the read that ends after it. */
export const readAfter = Effect.fnUntraced(function* <A, E, R>(
  effect: Effect.Effect<A, E, R>
) {
  const next = yield* snapshots.pipe(
    Stream.drop(1),
    Stream.filter((snapshot) => snapshot !== null),
    Stream.runHead,
    Effect.forkChild({ startImmediately: true })
  );
  yield* effect;
  return Option.getOrThrow(yield* Fiber.join(next));
});

/** The read that comes due once the test clock moves by `duration`. */
export const readIn = (duration: Duration.Input) =>
  readAfter(advance(duration));
