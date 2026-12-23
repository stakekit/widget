import { describe, expect, it } from "@effect/vitest";
import { type Config, type Connector, createConfig, http } from "@wagmi/core";
import {
  Deferred,
  Effect,
  Fiber,
  Option,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";
import { TestClock } from "effect/testing";
import { type Chain, createClient } from "viem";
import { mainnet, optimism } from "viem/chains";

import { makeWalletStateRuntime } from "../../../src/services/wallet/internal/runtime/state.ts";
import type { WalletController } from "../../../src/services/wallet/internal/runtime/wagmi-config.ts";
import type { WalletCoreState } from "../../../src/services/wallet/wallet-state.ts";
import {
  makeDefaultConfig,
  makeWalletTestController,
} from "./wallet-test-controller.ts";

const address = "0x0000000000000000000000000000000000000001";
const nextAddress = "0x0000000000000000000000000000000000000002";
const disconnectedConnection = {
  address: undefined,
  addresses: undefined,
  chain: undefined,
  chainId: undefined,
  connector: undefined,
  isConnected: false,
  isConnecting: false,
  isDisconnected: true,
  isReconnecting: false,
  status: "disconnected",
} as const satisfies WalletCoreState["connection"];

const connectedConnection = (
  connector: Connector
): WalletCoreState["connection"] => ({
  address,
  addresses: [address],
  chain: mainnet,
  chainId: mainnet.id,
  connector,
  isConnected: true,
  isConnecting: false,
  isDisconnected: false,
  isReconnecting: false,
  status: "connected",
});

const reconnectingConnection = {
  ...disconnectedConnection,
  isDisconnected: false,
  isReconnecting: true,
  status: "reconnecting",
} as const satisfies WalletCoreState["connection"];

const makeController = (wagmiConfig: Config) =>
  makeWalletTestController({
    actions: {},
    evmConfig: {
      evmChains: [mainnet],
      evmChainsMap: {
        ethereum: { network: "ethereum", wagmiChain: mainnet },
      },
    },
    queryParamsInitChainId: undefined,
    wagmiConfig,
  });

describe("Wallet State runtime", () => {
  it.effect("publishes a connecting state until enrichment completes", () =>
    Effect.gen(function* () {
      const enrichmentStarted = yield* Deferred.make<void>();
      const enrichmentRelease = yield* Deferred.make<ReadonlyArray<Chain>>();
      const connector = {
        $filteredChains: Stream.fromEffect(
          Effect.gen(function* () {
            yield* Deferred.succeed(enrichmentStarted, undefined);
            return yield* Deferred.await(enrichmentRelease);
          })
        ),
        id: "controlled",
        name: "Controlled",
        type: "controlled",
        uid: "controlled-uid",
      } as unknown as Connector;
      const controller = makeController(makeDefaultConfig());
      const core = yield* SubscriptionRef.make<WalletCoreState>({
        connection: disconnectedConnection,
        connectors: [connector],
      });

      const result = yield* Effect.scoped(
        Effect.gen(function* () {
          const state = yield* makeWalletStateRuntime({
            controller: controller as WalletController,
            core: {
              current: SubscriptionRef.get(core),
              states: SubscriptionRef.changes(core),
            },
            readStoredPublicKeys: Effect.succeed({}),
          });
          const connected = yield* state.contexts.pipe(
            Stream.filter(
              (context) => context.state.connection.status === "connected"
            ),
            Stream.runHead,
            Effect.map(Option.getOrThrow),
            Effect.forkChild({ startImmediately: true })
          );
          yield* SubscriptionRef.set(core, {
            connection: connectedConnection(connector),
            connectors: [connector],
          });
          yield* Deferred.await(enrichmentStarted);
          const whileEnriching = yield* state.context;
          yield* Deferred.succeed(enrichmentRelease, [optimism]);
          return {
            connected: yield* Fiber.join(connected),
            whileEnriching,
          };
        })
      );

      expect(result.whileEnriching.state.connection).toMatchObject({
        address,
        chain: mainnet,
        connector,
        network: "ethereum",
        status: "connecting",
      });
      expect(result.connected.state.connection).toMatchObject({
        connectorChains: [optimism],
        status: "connected",
      });
    })
  );

  it.effect("starts without a Cosmos wallet that never gives its key", () =>
    Effect.gen(function* () {
      const asked = yield* Deferred.make<void>();
      const requests = yield* Ref.make(0);
      const connector = {
        $chainWallet: Stream.succeed({
          getAccount: Ref.update(requests, (count) => count + 1).pipe(
            Effect.andThen(Deferred.succeed(asked, undefined)),
            Effect.andThen(Effect.never)
          ),
        }),
        id: "cosmos",
        name: "Cosmos",
        type: "cosmosProvider",
        uid: "cosmos-uid",
      } as unknown as Connector;
      const core = yield* SubscriptionRef.make<WalletCoreState>({
        connection: connectedConnection(connector),
        connectors: [connector],
      });
      // The test clock stands still: the start waits for no answer.
      const state = yield* makeWalletStateRuntime({
        controller: makeController(makeDefaultConfig()),
        core: {
          current: SubscriptionRef.get(core),
          states: SubscriptionRef.changes(core),
        },
        readStoredPublicKeys: Effect.succeed({}),
      });
      const connection = state.context.pipe(
        Effect.map((context) => context.state.connection)
      );
      expect(yield* connection).toMatchObject({
        address,
        status: "connecting",
      });

      const connected = yield* state.contexts.pipe(
        Stream.map((context) => context.state.connection),
        Stream.filter(({ status }) => status === "connected"),
        Stream.runHead,
        Effect.map(Option.getOrThrow),
        Effect.forkChild({ startImmediately: true })
      );
      yield* Deferred.await(asked);
      // The limit starts after the request.
      yield* TestClock.withLive(Effect.sleep("1 millis"));
      yield* TestClock.adjust("5 seconds");
      expect(yield* Fiber.join(connected)).toMatchObject({
        additionalAddresses: null,
      });
      expect(yield* Ref.get(requests)).toBe(1);
    }).pipe(Effect.scoped)
  );

  it.effect("shows a connector's chains with the icons the host mapped", () =>
    Effect.gen(function* () {
      const iconUrl = "https://host.test/eth.svg";
      const connector = {
        $filteredChains: Stream.succeed([mainnet, optimism]),
        id: "ledgerLive",
        name: "Ledger Live",
        type: "ledgerLive",
        uid: "ledger",
        $accountsOnCurrentChain: Stream.succeed([]),
        $currentAccountId: Stream.succeed(undefined),
        $disabledChains: Stream.succeed([mainnet]),
      } as unknown as Connector;
      const controller = makeController(
        createConfig({
          // As `chainIconMapping` leaves them.
          chains: [{ ...mainnet, iconUrl } as Chain, optimism],
          client: ({ chain }) => createClient({ chain, transport: http() }),
          multiInjectedProviderDiscovery: false,
          storage: null,
        })
      );
      const core: WalletCoreState = {
        connection: connectedConnection(connector),
        connectors: [connector],
      };

      const { state } = yield* Effect.scoped(
        makeWalletStateRuntime({
          controller,
          core: { current: Effect.succeed(core), states: Stream.never },
          readStoredPublicKeys: Effect.succeed({}),
        }).pipe(Effect.flatMap((runtime) => runtime.context))
      );

      expect(state.connection.connectorChains).toMatchObject([
        { id: mainnet.id, iconUrl },
        { id: optimism.id },
      ]);
      expect(state.ledger.disabledChains).toMatchObject([{ iconUrl }]);
    })
  );

  it.effect(
    "removes and restores external chain availability without changing core identity",
    () =>
      Effect.gen(function* () {
        const chains = yield* SubscriptionRef.make<Chain[]>([mainnet]);
        const connector = {
          $filteredChains: SubscriptionRef.changes(chains),
          $hostAccount: Stream.succeed({ address, publicKeys: undefined }),
          id: "externalProviderConnector",
          name: "External Provider",
          type: "externalProvider",
          uid: "external-provider",
        } as unknown as Connector;
        const controller = makeController(makeDefaultConfig());
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: connectedConnection(connector),
          connectors: [connector],
        });

        const result = yield* Effect.scoped(
          Effect.gen(function* () {
            const state = yield* makeWalletStateRuntime({
              controller: controller as WalletController,
              core: {
                current: SubscriptionRef.get(core),
                states: SubscriptionRef.changes(core),
              },
              readStoredPublicKeys: Effect.succeed({}),
            });
            const excluded = yield* state.contexts.pipe(
              Stream.filter(
                (context) => context.state.connection.status === "unsupported"
              ),
              Stream.runHead,
              Effect.map(Option.getOrThrow),
              Effect.forkChild({ startImmediately: true })
            );
            yield* SubscriptionRef.set(chains, [optimism]);
            const unsupported = yield* Fiber.join(excluded);
            const restored = yield* state.contexts.pipe(
              Stream.filter(
                (context) => context.state.connection.status === "connected"
              ),
              Stream.runHead,
              Effect.map(Option.getOrThrow),
              Effect.forkChild({ startImmediately: true })
            );
            yield* SubscriptionRef.set(chains, [mainnet]);
            return { restored: yield* Fiber.join(restored), unsupported };
          })
        );

        expect(result.unsupported.core.connection).toMatchObject({
          address,
          chainId: mainnet.id,
          status: "connected",
        });
        expect(result.unsupported.state.connection).toMatchObject({
          additionalAddresses: null,
          address,
          chain: mainnet,
          connector,
          connectorChains: [optimism],
          ledgerAccounts: null,
          network: null,
          status: "unsupported",
        });
        expect(result.restored.state.connection).toMatchObject({
          address,
          chain: mainnet,
          connector,
          connectorChains: [controller.wagmiConfig.chains[0]],
          network: "ethereum",
          status: "connected",
        });
      })
  );

  it.effect("keeps the last Wallet Scope Owner through a reconnect gap", () =>
    Effect.gen(function* () {
      const connector = {
        id: "stable",
        name: "Stable",
        type: "injected",
        uid: "stable-uid",
      } as unknown as Connector;
      const controller = makeController(makeDefaultConfig());
      const core = yield* SubscriptionRef.make<WalletCoreState>({
        connection: connectedConnection(connector),
        connectors: [connector],
      });

      const result = yield* Effect.scoped(
        Effect.gen(function* () {
          const state = yield* makeWalletStateRuntime({
            controller: controller as WalletController,
            core: {
              current: SubscriptionRef.get(core),
              states: SubscriptionRef.changes(core),
            },
            readStoredPublicKeys: Effect.succeed({}),
          });
          const connecting = yield* state.contexts.pipe(
            Stream.filter(
              (context) => context.state.connection.status === "connecting"
            ),
            Stream.runHead,
            Effect.map(Option.getOrThrow),
            Effect.forkChild({ startImmediately: true })
          );
          yield* SubscriptionRef.set(core, {
            connection: reconnectingConnection,
            connectors: [connector],
          });
          return yield* Fiber.join(connecting);
        })
      );

      expect(result.state.connection).toMatchObject({
        address,
        chain: mainnet,
        connector,
        network: "ethereum",
        status: "connecting",
      });
    })
  );

  it.effect(
    "publishes a new Wallet Scope Owner before connector enrichment completes",
    () =>
      Effect.gen(function* () {
        const connector = {
          id: "stable",
          name: "Stable",
          type: "injected",
          uid: "stable-uid",
        } as unknown as Connector;
        const controller = makeController(makeDefaultConfig());
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: connectedConnection(connector),
          connectors: [connector],
        });

        const result = yield* Effect.scoped(
          Effect.gen(function* () {
            const state = yield* makeWalletStateRuntime({
              controller: controller as WalletController,
              core: {
                current: SubscriptionRef.get(core),
                states: SubscriptionRef.changes(core),
              },
              readStoredPublicKeys: Effect.succeed({}),
            });
            const changed = yield* state.contexts.pipe(
              Stream.filter(
                (context) =>
                  context.state.connection.status === "connecting" &&
                  context.state.connection.address === nextAddress
              ),
              Stream.runHead,
              Effect.map(Option.getOrThrow),
              Effect.forkChild({ startImmediately: true })
            );
            yield* SubscriptionRef.set(core, {
              connection: {
                ...reconnectingConnection,
                address: nextAddress,
                addresses: [nextAddress],
                chain: mainnet,
                chainId: mainnet.id,
              },
              connectors: [connector],
            });
            return yield* Fiber.join(changed);
          })
        );

        expect(result.state.connection).toMatchObject({
          address: nextAddress,
          chain: mainnet,
          connector,
          network: "ethereum",
          status: "connecting",
        });
      })
  );

  it.effect(
    "keeps commands available when only the connector inventory changes",
    () =>
      Effect.gen(function* () {
        const enrichmentStarted = yield* Deferred.make<void>();
        const enrichmentRelease = yield* Deferred.make<ReadonlyArray<Chain>>();
        const subscriptions = yield* Ref.make(0);
        const connector = {
          $filteredChains: Stream.fromEffect(
            Ref.getAndUpdate(subscriptions, (count) => count + 1).pipe(
              Effect.flatMap((count) =>
                count === 0
                  ? Effect.succeed<ReadonlyArray<Chain>>([mainnet])
                  : Effect.gen(function* () {
                      yield* Deferred.succeed(enrichmentStarted, undefined);
                      return yield* Deferred.await(enrichmentRelease);
                    })
              )
            )
          ),
          id: "stable",
          name: "Stable",
          type: "injected",
          uid: "stable-uid",
        } as unknown as Connector;
        const discoveredConnector = {
          id: "discovered",
          name: "Discovered",
          type: "injected",
          uid: "discovered-uid",
        } as unknown as Connector;
        const connection = connectedConnection(connector);
        const controller = makeController(makeDefaultConfig());
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection,
          connectors: [connector],
        });

        const result = yield* Effect.scoped(
          Effect.gen(function* () {
            const state = yield* makeWalletStateRuntime({
              controller: controller as WalletController,
              core: {
                current: SubscriptionRef.get(core),
                states: SubscriptionRef.changes(core),
              },
              readStoredPublicKeys: Effect.succeed({}),
            });
            yield* SubscriptionRef.set(core, {
              connection,
              connectors: [connector, discoveredConnector],
            });
            yield* Deferred.await(enrichmentStarted);
            const whileEnriching = yield* state.context;
            yield* Deferred.succeed(enrichmentRelease, [optimism]);

            return whileEnriching;
          })
        );

        expect(result.state.connection).toMatchObject({
          connector,
          status: "connected",
        });
      })
  );

  it.effect(
    "retires the previous connector while Cosmos enrichment is pending",
    () =>
      Effect.gen(function* () {
        const publicKey = "A".repeat(44);
        const enrichmentStarted = yield* Deferred.make<void>();
        const enrichmentRelease =
          yield* Deferred.make<Record<string, string>>();
        const firstConnector = {
          id: "first",
          name: "First",
          type: "injected",
          uid: "first-uid",
        } as unknown as Connector;
        const cosmosConnector = {
          $chainWallet: Stream.succeed({ chainId: "cosmoshub-4" } as never),
          id: "cosmos",
          name: "Cosmos",
          toBase64: () => "unused",
          type: "cosmosProvider",
          uid: "cosmos-uid",
        } as unknown as Connector;
        const controller = makeController(makeDefaultConfig());
        const core = yield* SubscriptionRef.make<WalletCoreState>({
          connection: connectedConnection(firstConnector),
          connectors: [firstConnector, cosmosConnector],
        });

        const result = yield* Effect.scoped(
          Effect.gen(function* () {
            const state = yield* makeWalletStateRuntime({
              controller: controller as WalletController,
              core: {
                current: SubscriptionRef.get(core),
                states: SubscriptionRef.changes(core),
              },
              readStoredPublicKeys: Effect.gen(function* () {
                yield* Deferred.succeed(enrichmentStarted, undefined);
                return yield* Deferred.await(enrichmentRelease);
              }),
            });
            const connected = yield* state.contexts.pipe(
              Stream.filter(
                (context) =>
                  context.state.connection.status === "connected" &&
                  context.state.connection.connector.uid === cosmosConnector.uid
              ),
              Stream.runHead,
              Effect.map(Option.getOrThrow),
              Effect.forkChild({ startImmediately: true })
            );
            yield* SubscriptionRef.set(core, {
              connection: connectedConnection(cosmosConnector),
              connectors: [firstConnector, cosmosConnector],
            });
            yield* Deferred.await(enrichmentStarted);
            const whileEnriching = yield* state.context;
            yield* Deferred.succeed(enrichmentRelease, {
              [address]: publicKey,
            });

            return {
              connected: yield* Fiber.join(connected),
              whileEnriching,
            };
          })
        );

        expect(result.whileEnriching.state.connection.status).toBe(
          "connecting"
        );
        expect(result.connected.state.connection).toMatchObject({
          additionalAddresses: { cosmosPubKey: publicKey },
          status: "connected",
        });
      })
  );
});
