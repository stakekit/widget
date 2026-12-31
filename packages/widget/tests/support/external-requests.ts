import { Effect, Layer, Option, Stream, SubscriptionRef } from "effect";
import type { Duration } from "effect";
import { Query } from "effect/ui";
import { mainnet } from "viem/chains";

import type { YieldAction } from "../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../src/domain/earn/external-request.ts";
import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import {
  WalletScopeKey,
  type WalletScopeOwner,
  walletScopeOwnerKey,
} from "../../src/domain/wallet/wallet-scope.ts";
import type { SKWallet } from "../../src/public-api/types.ts";
import { PendingExternalRequests } from "../../src/queries/pending-external-requests/pending-external-requests.ts";
import type { YieldOperations } from "../../src/services/api/operations.ts";
import type { YieldResourceSource } from "../../src/services/api/resource-sources.ts";
import { WidgetConfigService } from "../../src/services/config/widget-config.ts";
import {
  ExternalRequests,
  type ExternalRequestsSnapshot,
} from "../../src/services/external-requests/external-requests.ts";
import { PageVisibility } from "../../src/services/external-requests/page-visibility.ts";
import { solana } from "../../src/services/wallet/internal/adapters/configured-chains.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../fixtures/index.ts";
import { makeConnectedWalletState } from "../fixtures/wallet-state.ts";
import {
  advance,
  flush,
  unreachable,
  yieldResourceSourceLayer,
} from "./queries.ts";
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

const ethereumWallet = {
  chain: mainnet,
  scope: new WalletScopeKey({
    address: WalletAddress.make("0x0000000000000000000000000000000000000001"),
    network: "ethereum",
  }),
};

/** A host's Solana wallet, for `externalRequestsKit` to connect instead. */
export const solanaWallet = {
  chain: solana,
  scope: new WalletScopeKey({
    address: WalletAddress.make("11111111111111111111111111111111"),
    network: "solana",
  }),
};

type HostWallet = typeof ethereumWallet | typeof solanaWallet;

/** The Wallet Scope Owner `externalRequestsKit` connects by default. */
export const requestsOwner = walletScopeOwnerKey(ethereumWallet.scope);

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

type Listing = ReadonlyArray<YieldAction> | null;

const hostConfiguration = (
  getTransactionStatus: GetTransactionStatus | null,
  wallet: HostWallet = ethereumWallet
) =>
  ({
    apiKey: "test-key",
    variant: "default",
    externalProviders: {
      type: "generic",
      currentAddress: wallet.scope.address,
      currentChain: wallet.chain.id,
      provider: {
        ...(getTransactionStatus && { getTransactionStatus }),
        switchChain: async () => {},
        signMessage: async () => ({ type: "cancelled" }) as const,
        sendTransaction: async () => ({ type: "cancelled" }) as const,
      },
    },
  }) as const;

/** The real ExternalRequests service for `wallet`, `requestsOwner`'s by default. */
export const externalRequestsKit = Effect.fn("externalRequestsKit")(function* ({
  actions,
  getActivityAction,
  getTransactionStatus,
  wallet: hostWallet = ethereumWallet,
  yieldOperations = {},
}: {
  /** What Yield lists; null while it can't be reached. */
  readonly actions: () => Listing | Promise<Listing>;
  /** Yield's own read of one action. */
  readonly getActivityAction?: YieldResourceSource["Service"]["getActivityAction"];
  /** Null for a host wallet that does not track its requests. */
  readonly getTransactionStatus: GetTransactionStatus | null;
  readonly wallet?: HostWallet;
  readonly yieldOperations?: Partial<YieldOperations["Service"]>;
}) {
  const visibility = Query.makeSignal();
  const wallet = makeConnectedWalletState(hostWallet.scope);
  const kit = yield* makeTransactionWorkflowTestKit({
    initialWalletState: {
      ...wallet,
      connection: { ...wallet.connection, chain: hostWallet.chain },
    },
    yieldOperations,
  });
  return {
    layer: ExternalRequests.layer.pipe(
      Layer.provideMerge([
        kit.layer,
        yieldResourceSourceLayer({
          ...(getActivityAction && { getActivityAction }),
          listActivity: () =>
            Effect.promise(async () => actions()).pipe(
              Effect.flatMap((items) =>
                items === null
                  ? Effect.fail(unreachable("yield-activity"))
                  : Effect.succeed({
                      items,
                      total: items.length,
                      offset: 0,
                      limit: 50,
                    })
              )
            ),
        }),
        widgetConfigLayer(hostConfiguration(getTransactionStatus, hostWallet)),
        Layer.succeed(PageVisibility, visibility),
      ])
    ),
    events: kit.events.publishedEvents,
    setVisible: visibility.set,
  } as const;
});

/**
 * The host page passes a new provider object, as each time it renders: for the
 * connected wallet, or for `wallet`, which the widget has yet to connect.
 */
export const replaceProvider = (
  getTransactionStatus: GetTransactionStatus,
  wallet?: HostWallet
) =>
  WidgetConfigService.use((config) =>
    config.apply(
      getTestWidgetConfig(hostConfiguration(getTransactionStatus, wallet))
    )
  );

const snapshotsOf = (owner: WalletScopeOwner) =>
  Stream.unwrap(
    ExternalRequests.useSync((requests) => requests.snapshots(owner))
  );

/** What the service holds now for `requestsOwner`. */
export const currentSnapshot = snapshotsOf(requestsOwner).pipe(
  Stream.runHead,
  Effect.map(Option.getOrNull)
);

/**
 * Waits for the first read of `owner`'s requests, however long the layers
 * take to start, and for every answer that needs no time to pass.
 */
export const firstReadOf = (owner: WalletScopeOwner) => {
  const read = snapshotsOf(owner).pipe(
    Stream.filter((snapshot) => snapshot !== null),
    Stream.runHead,
    Effect.map(Option.getOrThrow)
  );
  return read.pipe(Effect.andThen(flush), Effect.andThen(read));
};

export const firstRead = firstReadOf(requestsOwner);

/** What is known once `effect` ran and everything it caused settled. */
export const readAfter = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.andThen(flush), Effect.andThen(firstRead));

/** The read that comes due once the test clock moves by `duration`. */
export const readIn = (duration: Duration.Input) =>
  readAfter(advance(duration));
