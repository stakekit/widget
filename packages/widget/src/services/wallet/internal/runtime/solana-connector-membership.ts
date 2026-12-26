import type { Config, Connector, CreateConnectorFn } from "@wagmi/core";
import {
  Array as EArray,
  Effect,
  Option,
  Ref,
  type Scope,
  Semaphore,
  Stream,
} from "effect";

import { WalletIntegrationError } from "../../wallet-errors.ts";
import {
  isSolanaConnector,
  type SolanaConnector,
} from "../adapters/solana/solana-connector-meta.ts";
import type { SolanaRuntime } from "../platform/solana-platform.ts";
import type { WagmiCoreObservation } from "../platform/wagmi-platform.ts";
import type {
  SolanaWalletDescriptor,
  SolanaWalletSnapshot,
} from "./solana-runtime.ts";
import type { WagmiActions } from "./wagmi-actions.ts";

type DescribedSolanaConnector = SolanaConnector & {
  readonly walletDetails: unknown;
};

type SolanaConnectorMembershipOptions = {
  readonly actions: Pick<WagmiActions, "disconnect">;
  readonly config: Config;
  readonly core: WagmiCoreObservation;
  /** None for a wallet the Wallet Policy filters. */
  readonly createConnector: (
    wallet: SolanaWalletDescriptor
  ) => Effect.Effect<Option.Option<CreateConnectorFn>, WalletIntegrationError>;
  readonly runtime: SolanaRuntime;
};

const isDescribedSolanaConnector = (
  connector: Connector
): connector is DescribedSolanaConnector =>
  isSolanaConnector(connector) && "walletDetails" in connector;

const sameConnectors = (
  current: ReadonlyArray<Connector>,
  next: ReadonlyArray<Connector>
) =>
  current.length === next.length &&
  current.every((connector, index) => connector === next[index]);

export const installSolanaConnectorMembership = Effect.fn(
  "installSolanaConnectorMembership"
)(function* ({
  config,
  core,
  createConnector,
  runtime,
  actions,
}: SolanaConnectorMembershipOptions): Effect.fn.Return<
  void,
  never,
  Scope.Scope
> {
  const initialConnectors = config.connectors;
  const initialSolanaIndex = initialConnectors.findIndex(
    isDescribedSolanaConnector
  );
  const initialCache = new Map<
    SolanaWalletDescriptor["adapter"],
    DescribedSolanaConnector
  >();
  for (const connector of initialConnectors) {
    if (isDescribedSolanaConnector(connector)) {
      initialCache.set(connector.solanaAdapter, connector);
    }
  }
  const connectorCache = yield* Ref.make(initialCache);
  const synchronizationPermit = yield* Semaphore.make(1);

  const setupConnector = Effect.fn("setupConnector")(function* (
    wallet: SolanaWalletDescriptor
  ) {
    const cached = (yield* Ref.get(connectorCache)).get(wallet.adapter);
    if (cached) return Option.some(cached);

    const factory = yield* createConnector(wallet);
    if (Option.isNone(factory)) return Option.none();
    const connector = yield* Effect.try({
      try: () => config._internal.connectors.setup(factory.value),
      catch: (cause) =>
        new WalletIntegrationError({
          cause,
          message: "Could not set up Solana connector",
          operation: "solana-connector-membership",
        }),
    });
    if (!isDescribedSolanaConnector(connector)) {
      return yield* new WalletIntegrationError({
        message: "Expected a Solana connector from membership factory",
        operation: "solana-connector-membership",
      });
    }
    yield* Ref.update(connectorCache, (cache) => {
      const next = new Map(cache);
      next.set(wallet.adapter, connector);
      return next;
    });
    return Option.some(connector);
  });

  const synchronize = Effect.fn("synchronize")(function* (
    snapshot: SolanaWalletSnapshot
  ) {
    const current = config.connectors.filter(isDescribedSolanaConnector);
    const currentByName = new Map(
      current.map((connector) => [connector.name, connector])
    );
    const desiredNames = new Set<string>(
      snapshot.wallets.map((wallet) => wallet.adapter.name)
    );
    const activeUids = new Set(config.state.connections.keys());
    const desired = yield* Effect.forEach(
      snapshot.wallets,
      Effect.fnUntraced(function* (wallet) {
        const visible = currentByName.get(wallet.adapter.name);
        if (!visible || visible.solanaAdapter === wallet.adapter) {
          return yield* setupConnector(wallet);
        }
        if (!activeUids.has(visible.uid)) {
          return yield* setupConnector(wallet);
        }
        if (
          visible.solanaAdapterSource === "fallback" &&
          wallet.source === "standard"
        ) {
          return Option.some(visible);
        }
        if (visible.solanaAdapterSource === "standard") {
          yield* actions.disconnect({ connector: visible });
          return yield* setupConnector(wallet);
        }
        return Option.some(visible);
      }),
      { concurrency: 1 }
    ).pipe(Effect.map(EArray.getSomes));
    const retained = yield* Effect.forEach(
      current,
      Effect.fnUntraced(function* (visible) {
        if (desiredNames.has(visible.name)) return [];
        if (
          activeUids.has(visible.uid) &&
          visible.solanaAdapterSource === "standard"
        ) {
          yield* actions.disconnect({ connector: visible });
          return [];
        }
        return activeUids.has(visible.uid) ? [visible] : [];
      }),
      { concurrency: 1 }
    ).pipe(Effect.map((groups) => groups.flat()));
    const next = [...desired, ...retained];
    if (sameConnectors(current, next)) return;

    yield* Effect.sync(() => {
      config._internal.connectors.setState((all) => {
        const nonSolana = all.filter(
          (connector) => !isDescribedSolanaConnector(connector)
        );
        const insertionIndex =
          initialSolanaIndex < 0
            ? nonSolana.length
            : Math.min(initialSolanaIndex, nonSolana.length);
        return [
          ...nonSolana.slice(0, insertionIndex),
          ...next,
          ...nonSolana.slice(insertionIndex),
        ];
      });
    });
  });

  const runSynchronization = Effect.fn("runSynchronization")(function* (
    snapshot: Parameters<typeof synchronize>[0]
  ) {
    yield* synchronizationPermit.withPermit(
      synchronize(snapshot).pipe(
        Effect.catch((cause) =>
          Effect.logWarning("Solana connector synchronization failed").pipe(
            Effect.annotateLogs({ cause })
          )
        )
      )
    );
  });

  yield* runtime.current.pipe(Effect.flatMap(runSynchronization));
  yield* runtime.states.pipe(
    Stream.runForEach(runSynchronization),
    Effect.forkScoped({ startImmediately: true })
  );
  yield* core.states.pipe(
    Stream.runForEach(() =>
      runtime.current.pipe(Effect.flatMap(runSynchronization))
    ),
    Effect.forkScoped({ startImmediately: true })
  );
});
