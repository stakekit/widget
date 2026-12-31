import {
  type Duration,
  Effect,
  Layer,
  Option,
  Scheduler,
  Stream,
  SubscriptionRef,
} from "effect";
import { TestClock } from "effect/testing";
import { mainnet } from "viem/chains";

import type { YieldAction } from "../../src/domain/earn/action-models";
import { ExternalRequest } from "../../src/domain/earn/external-request";
import {
  ExternalRequestId,
  WalletAddress,
} from "../../src/domain/identity/identifiers";
import {
  WalletScopeKey,
  type WalletScopeOwner,
  walletScopeOwnerKey,
} from "../../src/domain/wallet/wallet-scope";
import type { SKWallet } from "../../src/public-api/types";
import type { YieldOperations } from "../../src/services/api/operations";
import {
  ApiRequestError,
  type YieldResourceSource,
} from "../../src/services/api/resource-sources";
import { WidgetConfigService } from "../../src/services/config/widget-config";
import { ExternalRequests } from "../../src/services/external-requests/external-requests";
import {
  PageVisibility,
  type PageVisibilityState,
} from "../../src/services/page-visibility";
import { solana } from "../../src/services/wallet/internal/adapters/configured-chains";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../fixtures/index";
import { makeConnectedWalletState } from "../fixtures/wallet-state";
import { yieldResourceSourceLayer } from "./services/resource-sources";
import { makeTransactionWorkflowTestKit } from "./transaction-workflow-test-kit";

/** The fiber work queued under `observedScheduler`: in all, and not run yet. */
const fiberTasks = { queued: 0, waiting: 0 };

/** The test's scheduler, counting in `fiberTasks` what it is given to run. */
const observedScheduler = Layer.effect(
  Scheduler.Scheduler,
  Effect.map(Scheduler.Scheduler, (scheduler): Scheduler.Scheduler => ({
    executionMode: scheduler.executionMode,
    shouldYield: (fiber) => scheduler.shouldYield(fiber),
    makeDispatcher: () => {
      const dispatcher = scheduler.makeDispatcher();
      return {
        flush: () => dispatcher.flush(),
        scheduleTask: (task, priority) => {
          fiberTasks.queued += 1;
          fiberTasks.waiting += 1;
          dispatcher.scheduleTask(() => {
            fiberTasks.waiting -= 1;
            task();
          }, priority);
        },
      };
    },
  }))
);

/**
 * Lets the service run until it only waits: for the test clock, or for a
 * promise the test holds. An event loop turn settles every promise that can
 * settle, so once one passes with no fiber work queued or left, nothing more
 * can happen by itself.
 */
export const flush = Effect.promise(async () => {
  const settled = async (): Promise<void> => {
    const { queued } = fiberTasks;
    const { promise, resolve } = Promise.withResolvers<void>();
    setTimeout(resolve, 0);
    await promise;
    if (fiberTasks.waiting > 0 || fiberTasks.queued !== queued) {
      await settled();
    }
  };
  await settled();
});

/** Moves the test clock, letting forked fibers run before and after. */
export const advance = (duration: Duration.Input) =>
  flush.pipe(Effect.andThen(TestClock.adjust(duration)), Effect.andThen(flush));

/** An API read the network could not reach. */
export const unreachable = (operation: string) =>
  new ApiRequestError({
    cause: new Error("offline"),
    failure: { _tag: "Unreachable" },
    operation,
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
        external: ExternalRequest.cases.Pending.make({
          id: ExternalRequestId.make(externalId),
        }),
      }),
    ],
  });

type GetTransactionStatus = NonNullable<SKWallet["getTransactionStatus"]>;

type Listing = ReadonlyArray<YieldAction> | null;

// Constants, as a host's own adapters are: only the object around them is new.
const hostAdapters = {
  switchChain: async () => {},
  signMessage: async () => ({ type: "cancelled" }) as const,
  sendTransaction: async () => ({ type: "cancelled" }) as const,
};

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
        ...hostAdapters,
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
  const visibility =
    yield* SubscriptionRef.make<PageVisibilityState>("visible");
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
        WidgetConfigService.layer(
          hostConfiguration(getTransactionStatus, hostWallet),
          {}
        ).pipe(Layer.orDie),
        Layer.succeed(PageVisibility, {
          changes: SubscriptionRef.changes(visibility),
        }),
      ]),
      Layer.provideMerge(observedScheduler)
    ),
    events: kit.events.publishedEvents,
    setVisible: (visible: boolean) =>
      SubscriptionRef.set(visibility, visible ? "visible" : "hidden").pipe(
        Effect.andThen(flush)
      ),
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
    config.update(hostConfiguration(getTransactionStatus, wallet))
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
