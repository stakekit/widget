import { describe, expect, it } from "@effect/vitest";
import type { Connector } from "@wagmi/core";
/**
 * The host's External Provider through the Widget Instance's wallet services
 * (`walletLayer` over `instanceLayer`), built as the Widget Instance builds
 * them: each build is one wallet runtime generation. A Host Configuration
 * update reaches them as the element applies it. Only the API is mocked.
 */
import {
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Scope,
  Stream,
  Struct,
} from "effect";
import { HttpResponse, http } from "msw";
import { avalanche, base, mainnet, optimism } from "viem/chains";
import { afterAll, afterEach, beforeAll, vi } from "vitest";

import { instanceLayer, walletLayer } from "../../src/app/instance-layer.ts";
import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import type { WalletRoutingId } from "../../src/domain/wallet/network.ts";
import type { WalletScopeOwner } from "../../src/domain/wallet/wallet-scope.ts";
import type {
  SKExternalProviders,
  SKNetwork,
  SKRawExternalProviders,
} from "../../src/public-api/types.ts";
import {
  checkHostConfiguration,
  type HostInput,
} from "../../src/services/config/host-configuration.ts";
import { WidgetConfigService } from "../../src/services/config/widget-config.ts";
import { HostEvents } from "../../src/services/host-events/host-events.ts";
import { HostWindow } from "../../src/services/navigation/router.ts";
import { walletCommandIdentity } from "../../src/services/wallet/wallet-command-identity.ts";
import { WalletConnectorSource } from "../../src/services/wallet/wallet-connector-source.ts";
import { WalletService } from "../../src/services/wallet/wallet-service.ts";
import type { NormalizedWalletState } from "../../src/services/wallet/wallet-state.ts";
import { yieldApiRoute } from "../mocks/api-routes.ts";
import { network } from "../mocks/network.ts";
import { instanceSeed, plainConnect } from "../support/instance-seed.ts";

const firstAddress = "0x0000000000000000000000000000000000000001";
const secondAddress = "0x0000000000000000000000000000000000000002";
const thirdAddress = "0x0000000000000000000000000000000000000003";
const plasmaChainId = 9745;
const ignoredChainsWarning =
  "External provider chains are not enabled for this widget and were ignored";

const externalProvider = (
  currentAddress: string,
  currentChain: NonNullable<SKExternalProviders["currentChain"]>,
  supportedChainIds: SKExternalProviders["supportedChainIds"] = [currentChain]
): SKExternalProviders => ({
  currentAddress,
  currentChain,
  supportedChainIds,
  type: "generic",
  provider: {
    sendTransaction: async () => ({
      type: "success",
      txHash: "transaction-hash",
    }),
    signMessage: async () => ({ type: "success", signature: "signature" }),
    switchChain: async () => {},
  },
});

type HostWallet = SKExternalProviders | SKRawExternalProviders;

const host = (externalProviders: HostWallet): HostInput => ({
  apiKey: "key",
  borrowEnabled: false,
  externalProviders,
  variant: "default",
});

beforeAll(() => {
  network.enable();
});

afterAll(() => {
  network.disable();
});

afterEach(() => {
  network.resetHandlers();
  vi.restoreAllMocks();
  localStorage.clear();
});

type ConnectedIdentity = {
  readonly address: string | undefined;
  readonly chainId: number | undefined;
};

type MountedWallet = Readonly<{
  wallet: () => NormalizedWalletState | undefined;
  chainsEnabled: () => boolean | undefined;
  /** Every connected identity the wallet reported, in order. */
  connectedIdentities: Array<ConnectedIdentity>;
  /** The real External Provider connector of this generation. */
  connector: Connector;
  account: () => Promise<{
    address: string | undefined;
    chainId: number;
    authorized: boolean;
  }>;
  /** Applies the host's new External Provider, as the element does. */
  updateProvider: (next: HostWallet) => Effect.Effect<void>;
  /** Asks the host for an account, as a connect button does. */
  connectHost: Effect.Effect<void>;
  /** Switches the wallet as the widget's picker does. */
  switchTo: (chainId: WalletRoutingId) => Effect.Effect<unknown>;
  /** Asks `owner`'s wallet for a signature, as a flow it started does. */
  signFor: (owner: WalletScopeOwner) => Effect.Effect<string, unknown>;
  /** Ends this generation, as removing the Widget Instance does. */
  unmount: Effect.Effect<void>;
}>;

/**
 * Builds one wallet runtime generation for the host's External Provider; it
 * ends with `unmount` or with the test.
 */
const mountWallet = Effect.fn("mountWallet")(function* (
  initialProvider: HostWallet
) {
  network.use(
    http.get(yieldApiRoute("/v1/networks"), () =>
      HttpResponse.json([
        { id: "ethereum" },
        { id: "optimism" },
        { id: "avalanche-c" },
        { id: "cosmos" },
      ])
    )
  );
  const seed = yield* instanceSeed(host(initialProvider));
  const scope = yield* Scope.make();
  yield* Effect.addFinalizer(() => Scope.close(scope, Exit.void));
  const context = yield* Layer.buildWithScope(
    walletLayer.pipe(
      Layer.provideMerge(instanceLayer),
      Layer.provideMerge(
        Layer.mergeAll(
          Layer.succeed(WidgetConfigService, seed.service),
          HostEvents.layer(document.createElement("div")),
          WalletConnectorSource.defaultLayer,
          Layer.succeed(HostWindow, window)
        )
      )
    ),
    scope
  );
  const service = Context.get(context, WalletService);
  const latest: {
    wallet?: NormalizedWalletState;
    chainsEnabled?: boolean;
  } = {};
  const connectedIdentities: Array<ConnectedIdentity> = [];
  yield* Stream.runForEach(service.states, ({ connection }) =>
    Effect.sync(() => {
      latest.wallet = connection;
      if (connection.status === "connected") {
        connectedIdentities.push({
          address: connection.address,
          chainId: connection.chain?.id,
        });
      }
    })
  ).pipe(Effect.forkIn(scope));
  yield* Stream.runForEach(service.externalProviderChainsEnabled, (enabled) =>
    Effect.sync(() => {
      latest.chainsEnabled = enabled;
    })
  ).pipe(Effect.forkIn(scope));
  const connectors = yield* Stream.runHead(service.connectors);
  const connector = Option.getOrThrow(connectors).find(
    (candidate) => candidate.id === "externalProviderConnector"
  );
  if (!connector)
    throw new Error("Expected the real external provider connector");
  let mounted = {
    host: host(initialProvider),
    configuration: seed.configuration,
    initParams: seed.initParams,
  };
  return {
    wallet: () => latest.wallet,
    chainsEnabled: () => latest.chainsEnabled,
    connectedIdentities,
    connector,
    connectHost: service.connectHost,
    account: async () => ({
      address: (await connector.getAccounts())[0],
      chainId: await connector.getChainId(),
      authorized: await connector.isAuthorized(),
    }),
    updateProvider: (next) =>
      Effect.suspend(() => {
        const check = checkHostConfiguration(host(next), mounted, plainConnect);
        if (check._tag !== "Accepted") {
          return Effect.die(new Error("rejected configuration"));
        }
        mounted = {
          host: host(next),
          configuration: check.configuration,
          initParams: mounted.initParams,
        };
        return seed.service.apply(check.configuration);
      }),
    switchTo: (chainId) =>
      Effect.suspend(() =>
        service.selectNetwork({
          intent: "Picker",
          chainId,
          expected: walletCommandIdentity(latest.wallet!),
        })
      ).pipe(Effect.orDie),
    signFor: (expectedOwner) =>
      service.signMessage({ message: "message", expectedOwner }),
    unmount: Scope.close(scope, Exit.void),
  } satisfies MountedWallet;
});

/** Waits until `assertion` passes, as the wallet settles in the background. */
const poll = (assertion: () => Promise<unknown>) => Effect.promise(assertion);

const waitForIdentity = (
  mounted: MountedWallet,
  address: string,
  chainId: number
) =>
  poll(() =>
    expect
      .poll(async () => ({
        account: await mounted.account(),
        wallet: {
          address: mounted.wallet()?.address,
          chainId: mounted.wallet()?.chain?.id,
          status: mounted.wallet()?.status,
        },
      }))
      .toEqual({
        account: { address, chainId, authorized: true },
        wallet: { address, chainId, status: "connected" },
      })
  );

const waitForDisconnected = (mounted: MountedWallet) =>
  poll(() =>
    expect
      .poll(async () => ({
        account: await mounted.account(),
        walletAddress: mounted.wallet()?.address,
        walletStatus: mounted.wallet()?.status,
      }))
      .toMatchObject({
        account: { address: undefined, authorized: false },
        walletAddress: null,
        walletStatus: "disconnected",
      })
  );

const waitForChainsEnabled = (mounted: MountedWallet, enabled: boolean) =>
  poll(() => expect.poll(() => mounted.chainsEnabled()).toBe(enabled));

const waitForUnsupported = (mounted: MountedWallet) =>
  poll(() =>
    expect
      .poll(() => ({
        network: mounted.wallet()?.network,
        status: mounted.wallet()?.status,
      }))
      .toEqual({ network: null, status: "unsupported" })
  );

const waitForStatus = (mounted: MountedWallet, status: string) =>
  poll(() => expect.poll(() => mounted.wallet()?.status).toBe(status));

const emitObsoleteIdentity = (connector: Connector) => {
  connector.onAccountsChanged([thirdAddress]);
  connector.onChainChanged(avalanche.id.toString());
};

describe("external provider runtime generations", () => {
  it.live("settles an initially empty host address as disconnected", () =>
    Effect.gen(function* () {
      const mounted = yield* mountWallet(externalProvider("", mainnet.id));

      yield* waitForDisconnected(mounted);
      expect(mounted.connectedIdentities).toEqual([]);
    })
  );

  it.live(
    "ignores an old connection that completes after a new generation starts",
    () =>
      Effect.gen(function* () {
        const first = yield* mountWallet(
          externalProvider(firstAddress, mainnet.id)
        );
        yield* waitForIdentity(first, firstAddress, mainnet.id);
        yield* first.updateProvider(externalProvider("", mainnet.id));
        yield* waitForDisconnected(first);
        const oldConnector = first.connector;
        const connect = oldConnector.connect.bind(oldConnector);
        const release = Promise.withResolvers<void>();
        const completed = Promise.withResolvers<void>();
        yield* Effect.addFinalizer(() => Effect.sync(() => release.resolve()));
        // Keep the real connector result and delay only its delivery to Wagmi.
        vi.spyOn(oldConnector, "connect").mockImplementation(
          async (parameters) => {
            const result = await connect(parameters);
            await release.promise;
            completed.resolve();
            return result;
          }
        );

        yield* first.updateProvider(externalProvider(firstAddress, mainnet.id));
        yield* waitForStatus(first, "connecting");
        yield* first.unmount;

        const second = yield* mountWallet(
          externalProvider(secondAddress, optimism.id)
        );
        yield* waitForIdentity(second, secondAddress, optimism.id);
        release.resolve();
        yield* Effect.promise(() => completed.promise);
        emitObsoleteIdentity(oldConnector);
        yield* waitForIdentity(second, secondAddress, optimism.id);
        expect(
          second.connectedIdentities.every(
            (identity) =>
              identity.address === secondAddress &&
              identity.chainId === optimism.id
          )
        ).toBe(true);
      })
  );

  it.live(
    "keeps an excluded host chain unsupported without reconnecting and restores it when allowed",
    () =>
      Effect.gen(function* () {
        const mounted = yield* mountWallet(
          externalProvider(firstAddress, mainnet.id, [mainnet.id, optimism.id])
        );
        yield* waitForIdentity(mounted, firstAddress, mainnet.id);
        const connect = vi.spyOn(mounted.connector, "connect");

        yield* mounted.updateProvider(
          externalProvider(firstAddress, mainnet.id, [optimism.id])
        );
        yield* poll(() =>
          expect
            .poll(async () => ({
              account: await mounted.account(),
              wallet: {
                address: mounted.wallet()?.address,
                chainId: mounted.wallet()?.chain?.id,
                network: mounted.wallet()?.network,
                status: mounted.wallet()?.status,
              },
            }))
            .toEqual({
              account: {
                address: firstAddress,
                chainId: mainnet.id,
                authorized: true,
              },
              wallet: {
                address: firstAddress,
                chainId: mainnet.id,
                network: null,
                status: "unsupported",
              },
            })
        );
        mounted.connectedIdentities.length = 0;

        // Gives a reconnection the time to start, if it would.
        yield* Effect.sleep("100 millis");
        expect(mounted.wallet()?.status).toBe("unsupported");
        expect(mounted.connectedIdentities).toEqual([]);
        expect(connect).not.toHaveBeenCalled();
        // The chain is enabled for the key; only the host's own list excludes
        // it, so the in-widget unsupported state handles it, not the notice.
        yield* waitForChainsEnabled(mounted, true);

        yield* mounted.updateProvider(
          externalProvider(firstAddress, mainnet.id, [mainnet.id, optimism.id])
        );
        yield* waitForIdentity(mounted, firstAddress, mainnet.id);
      })
  );

  for (const { name, supportedChainIds } of [
    { name: "an empty supported chain list", supportedChainIds: [] },
    {
      name: "a supported chain list outside the configured topology",
      supportedChainIds: [base.id],
    },
  ] satisfies Array<{
    name: string;
    supportedChainIds: SKExternalProviders["supportedChainIds"];
  }>) {
    it.live(
      `starts with the host chain unsupported for ${name} and recovers when the host sends an enabled chain`,
      () =>
        Effect.gen(function* () {
          const mounted = yield* mountWallet(
            externalProvider(firstAddress, mainnet.id, supportedChainIds)
          );

          yield* waitForChainsEnabled(mounted, false);
          yield* waitForUnsupported(mounted);

          yield* mounted.updateProvider(
            externalProvider(firstAddress, mainnet.id, [mainnet.id])
          );
          yield* waitForIdentity(mounted, firstAddress, mainnet.id);
          yield* waitForChainsEnabled(mounted, true);
        })
    );

    it.live(
      `keeps the live wallet and reports the host chain unsupported for ${name} until the host sends an enabled chain`,
      () =>
        Effect.gen(function* () {
          const mounted = yield* mountWallet(
            externalProvider(firstAddress, mainnet.id, [
              mainnet.id,
              optimism.id,
            ])
          );
          yield* waitForIdentity(mounted, firstAddress, mainnet.id);
          yield* waitForChainsEnabled(mounted, true);

          yield* mounted.updateProvider(
            externalProvider(firstAddress, mainnet.id, supportedChainIds)
          );
          yield* waitForChainsEnabled(mounted, false);
          yield* waitForUnsupported(mounted);

          yield* mounted.updateProvider(
            externalProvider(firstAddress, optimism.id, [
              mainnet.id,
              optimism.id,
            ])
          );
          yield* waitForIdentity(mounted, firstAddress, optimism.id);
          yield* waitForChainsEnabled(mounted, true);
        })
    );
  }

  it.live(
    "drops host chains that are not enabled, uses the remaining ones, and warns once per dropped chain",
    () =>
      Effect.gen(function* () {
        const consoleLog = vi.spyOn(console, "log");
        const ignoredChainWarnings = () =>
          consoleLog.mock.calls.flatMap((args) =>
            args.includes(ignoredChainsWarning) ? [args.at(-1)] : []
          );
        const withoutCurrentChain = (
          supportedChainIds: SKExternalProviders["supportedChainIds"]
        ): SKExternalProviders =>
          Struct.omit(
            externalProvider(firstAddress, mainnet.id, supportedChainIds),
            ["currentChain"]
          );

        const mounted = yield* mountWallet(
          withoutCurrentChain([base.id, optimism.id])
        );
        yield* waitForIdentity(mounted, firstAddress, optimism.id);
        yield* waitForChainsEnabled(mounted, true);

        yield* mounted.updateProvider(
          withoutCurrentChain([optimism.id, base.id])
        );
        yield* mounted.updateProvider(
          withoutCurrentChain([base.id, plasmaChainId, optimism.id])
        );
        yield* waitForIdentity(mounted, firstAddress, optimism.id);
        yield* poll(() =>
          expect
            .poll(ignoredChainWarnings)
            .toEqual([
              expect.objectContaining({ keys: [String(base.id)] }),
              expect.objectContaining({ keys: [String(plasmaChainId)] }),
            ])
        );
      })
  );

  it.live(
    "recovers onto the first enabled chain when a host without a current chain adds one",
    () =>
      Effect.gen(function* () {
        const mounted = yield* mountWallet(
          Struct.omit(
            externalProvider(firstAddress, mainnet.id, [plasmaChainId]),
            ["currentChain"]
          )
        );

        yield* waitForChainsEnabled(mounted, false);
        yield* waitForUnsupported(mounted);

        yield* mounted.updateProvider(
          Struct.omit(
            externalProvider(firstAddress, mainnet.id, [
              plasmaChainId,
              optimism.id,
            ]),
            ["currentChain"]
          )
        );
        yield* waitForIdentity(mounted, firstAddress, optimism.id);
        yield* waitForChainsEnabled(mounted, true);
      })
  );

  it.live(
    "reports a host current chain that is not enabled as unsupported while other chains remain, and recovers when the host switches",
    () =>
      Effect.gen(function* () {
        const mounted = yield* mountWallet(
          externalProvider(firstAddress, plasmaChainId, [
            plasmaChainId,
            mainnet.id,
          ])
        );

        // Another chain is enabled, so the in-widget unsupported state leads
        // back to it, not the notice.
        yield* waitForChainsEnabled(mounted, true);
        yield* waitForUnsupported(mounted);

        yield* mounted.updateProvider(
          externalProvider(firstAddress, mainnet.id, [
            plasmaChainId,
            mainnet.id,
          ])
        );
        yield* waitForIdentity(mounted, firstAddress, mainnet.id);
      })
  );

  it.live(
    "follows the host to another account on a chain the Widget does not know, without signing there",
    () =>
      Effect.gen(function* () {
        const signMessage = vi.fn(async () => ({
          type: "success" as const,
          signature: "signature",
        }));
        const wallet = externalProvider(firstAddress, mainnet.id, [
          mainnet.id,
          optimism.id,
        ]);
        const signing = {
          ...wallet,
          provider: { ...wallet.provider, signMessage },
        };
        const mounted = yield* mountWallet(signing);
        yield* waitForIdentity(mounted, firstAddress, mainnet.id);

        yield* mounted.updateProvider({
          ...signing,
          currentAddress: secondAddress,
          currentChain: 324,
        });
        yield* waitForUnsupported(mounted);
        expect(mounted.wallet()?.address).toBe(secondAddress);
        yield* waitForChainsEnabled(mounted, true);

        for (const address of [firstAddress, secondAddress]) {
          yield* Effect.flip(
            mounted.signFor({
              address: WalletAddress.make(address),
              network: "ethereum",
            })
          );
        }
        expect(signMessage).not.toHaveBeenCalled();
      })
  );

  describe("after a switch the widget asked for", () => {
    const chains = [mainnet.id, optimism.id, avalanche.id];
    const onOptimism = {
      address: WalletAddress.make(firstAddress),
      network: "optimism",
    } as const;
    /** On Optimism by the widget's switch; the host still reports Ethereum. */
    const switched = Effect.gen(function* () {
      const mounted = yield* mountWallet(
        externalProvider(firstAddress, mainnet.id, chains)
      );
      yield* waitForIdentity(mounted, firstAddress, mainnet.id);
      mounted.connectedIdentities.length = 0;
      yield* mounted.switchTo(optimism.id);
      yield* waitForIdentity(mounted, firstAddress, optimism.id);
      return mounted;
    });

    it.live("stays there and signs while the host never reports it", () =>
      Effect.gen(function* () {
        const mounted = yield* switched;
        // The host renders again with the chain it reported before.
        yield* mounted.updateProvider(
          externalProvider(firstAddress, mainnet.id, chains)
        );
        yield* Effect.sleep("100 millis");

        expect(yield* mounted.signFor(onOptimism)).toBe("signature");
        expect(
          mounted.connectedIdentities.every(
            ({ chainId }) => chainId === optimism.id
          )
        ).toBe(true);
      })
    );

    it.live("counts only what the host reports once it reports it late", () =>
      Effect.gen(function* () {
        const mounted = yield* switched;
        yield* mounted.updateProvider(
          externalProvider(firstAddress, optimism.id, chains)
        );
        expect(yield* mounted.signFor(onOptimism)).toBe("signature");

        yield* mounted.updateProvider(
          externalProvider(firstAddress, mainnet.id, chains)
        );
        yield* waitForIdentity(mounted, firstAddress, mainnet.id);
        yield* Effect.flip(mounted.signFor(onOptimism));
      })
    );

    it.live("follows the host to another chain it reports", () =>
      Effect.gen(function* () {
        const mounted = yield* switched;
        yield* mounted.updateProvider(
          externalProvider(firstAddress, avalanche.id, chains)
        );
        yield* waitForIdentity(mounted, firstAddress, avalanche.id);

        yield* mounted.updateProvider(
          externalProvider(firstAddress, 324, chains)
        );
        yield* waitForUnsupported(mounted);
        yield* Effect.flip(mounted.signFor(onOptimism));
      })
    );

    it.live.each([
      { name: "once the first disconnected", between: [""] },
      { name: "in place of the first", between: [] },
    ])(
      "does not count for another account on the same chain, $name",
      ({ between }) =>
        Effect.gen(function* () {
          const mounted = yield* mountWallet(
            externalProvider(firstAddress, 324, chains)
          );
          yield* waitForUnsupported(mounted);
          yield* mounted.switchTo(mainnet.id);
          yield* waitForIdentity(mounted, firstAddress, mainnet.id);

          for (const address of between) {
            yield* mounted.updateProvider(
              externalProvider(address, 324, chains)
            );
            yield* waitForDisconnected(mounted);
          }
          mounted.connectedIdentities.length = 0;
          yield* mounted.updateProvider(
            externalProvider(secondAddress, 324, chains)
          );
          yield* waitForUnsupported(mounted);

          expect(mounted.wallet()?.address).toBe(secondAddress);
          yield* Effect.flip(
            mounted.signFor({
              address: WalletAddress.make(secondAddress),
              network: "ethereum",
            })
          );
        })
    );
  });

  it.live("uses every configured chain when supportedChainIds is omitted", () =>
    Effect.gen(function* () {
      const mounted = yield* mountWallet(
        Struct.omit(externalProvider(firstAddress, mainnet.id), [
          "supportedChainIds",
        ])
      );
      yield* waitForIdentity(mounted, firstAddress, mainnet.id);

      yield* mounted.updateProvider(
        Struct.omit(externalProvider(secondAddress, optimism.id), [
          "supportedChainIds",
        ])
      );
      yield* waitForIdentity(mounted, secondAddress, optimism.id);
    })
  );

  it.live(
    "connects the restored identity after an earlier pending connection fails",
    () =>
      Effect.gen(function* () {
        const chains = [mainnet.id, optimism.id];
        const mounted = yield* mountWallet(
          externalProvider(firstAddress, mainnet.id, chains)
        );
        yield* waitForIdentity(mounted, firstAddress, mainnet.id);
        yield* mounted.updateProvider(externalProvider("", mainnet.id, chains));
        yield* waitForDisconnected(mounted);
        mounted.connectedIdentities.length = 0;
        const connector = mounted.connector;
        const connect = connector.connect.bind(connector);
        const release = Promise.withResolvers<void>();
        const failed = Promise.withResolvers<void>();
        yield* Effect.addFinalizer(() => Effect.sync(() => release.resolve()));
        vi.spyOn(connector, "connect").mockImplementationOnce(
          async (parameters) => {
            await connect(parameters);
            await release.promise;
            failed.resolve();
            throw new Error("The earlier external-provider connection failed");
          }
        );

        yield* mounted.updateProvider(
          externalProvider(firstAddress, mainnet.id, chains)
        );
        yield* waitForStatus(mounted, "connecting");
        yield* mounted.updateProvider(externalProvider("", mainnet.id, chains));
        yield* mounted.updateProvider(
          externalProvider(secondAddress, optimism.id, chains)
        );
        release.resolve();
        yield* Effect.promise(() => failed.promise);

        yield* waitForIdentity(mounted, secondAddress, optimism.id);
        expect(
          mounted.connectedIdentities.every(
            (identity) => identity.address === secondAddress
          )
        ).toBe(true);
      })
  );

  it.live(
    "keeps repeated generations isolated from every retired connector",
    () =>
      Effect.gen(function* () {
        const retiredConnectors: Array<Connector> = [];
        for (const provider of [
          externalProvider(firstAddress, mainnet.id),
          externalProvider(secondAddress, optimism.id),
          externalProvider(thirdAddress, avalanche.id),
          externalProvider(firstAddress, mainnet.id),
        ]) {
          const mounted = yield* mountWallet(provider);
          const chainId = provider.currentChain!;
          yield* waitForIdentity(mounted, provider.currentAddress, chainId);
          for (const connector of retiredConnectors) {
            connector.onAccountsChanged([secondAddress]);
            connector.onChainChanged(optimism.id.toString());
            connector.onDisconnect();
          }
          yield* waitForIdentity(mounted, provider.currentAddress, chainId);
          expect(
            mounted.connectedIdentities.every(
              (identity) =>
                identity.address === provider.currentAddress &&
                identity.chainId === chainId
            )
          ).toBe(true);
          retiredConnectors.push(mounted.connector);
          yield* mounted.unmount;
        }
      })
  );

  it.live(
    "follows live identity changes and ignores them from a retired generation",
    () =>
      Effect.gen(function* () {
        const chains = [mainnet.id, optimism.id];
        const first = yield* mountWallet(
          externalProvider(firstAddress, mainnet.id, chains)
        );
        yield* waitForIdentity(first, firstAddress, mainnet.id);
        const oldConnector = first.connector;
        yield* first.updateProvider(
          externalProvider(secondAddress, optimism.id, chains)
        );
        yield* waitForIdentity(first, secondAddress, optimism.id);
        yield* first.unmount;

        const second = yield* mountWallet(
          externalProvider(thirdAddress, avalanche.id)
        );
        yield* waitForIdentity(second, thirdAddress, avalanche.id);
        oldConnector.onAccountsChanged([firstAddress]);
        oldConnector.onChainChanged(mainnet.id.toString());
        oldConnector.onDisconnect();
        yield* waitForIdentity(second, thirdAddress, avalanche.id);
        expect(
          second.connectedIdentities.every(
            (identity) =>
              identity.address === thirdAddress &&
              identity.chainId === avalanche.id
          )
        ).toBe(true);
      })
  );
});

describe("a Raw External Provider's runtime", () => {
  const raw = (
    wallet: Partial<SKRawExternalProviders>,
    provider: Partial<SKRawExternalProviders["provider"]> = {}
  ): SKRawExternalProviders => ({
    type: "raw",
    currentAddress: firstAddress,
    currentNetwork: "ethereum",
    provider: {
      sendTransaction: async () => ({ type: "cancelled" }),
      switchNetwork: async () => {},
      ...provider,
    },
    ...wallet,
  });
  const waitForWallet = (
    mounted: MountedWallet,
    expected: Partial<NormalizedWalletState>
  ) => poll(() => expect.poll(() => mounted.wallet()).toMatchObject(expected));

  it.live("reads Cosmos with the host's public key of that account only", () =>
    Effect.gen(function* () {
      const cosmos = raw({
        currentAddress: "cosmos1first",
        currentNetwork: "cosmos",
        publicKeys: { cosmosPubKey: "first-key" },
      });
      const mounted = yield* mountWallet(cosmos);
      yield* waitForWallet(mounted, {
        status: "connected",
        network: "cosmos",
        address: WalletAddress.make("cosmos1first"),
        additionalAddresses: { cosmosPubKey: "first-key" },
      });

      yield* mounted.updateProvider(
        raw({ currentAddress: "cosmos1second", currentNetwork: "cosmos" })
      );
      yield* waitForWallet(mounted, {
        status: "connected",
        address: WalletAddress.make("cosmos1second"),
        additionalAddresses: null,
      });

      // Its own key can follow later, without another account change.
      yield* mounted.updateProvider({
        ...cosmos,
        currentAddress: "cosmos1second",
        publicKeys: { cosmosPubKey: "second-key" },
      });
      yield* waitForWallet(mounted, {
        address: WalletAddress.make("cosmos1second"),
        additionalAddresses: { cosmosPubKey: "second-key" },
      });
    })
  );

  it.live("arrives on another EVM network with another account at once", () =>
    Effect.gen(function* () {
      const published = Promise.withResolvers<void>();
      const switchNetwork = vi.fn<
        SKRawExternalProviders["provider"]["switchNetwork"]
      >(() => published.promise);
      const mounted = yield* mountWallet(raw({}, { switchNetwork }));
      yield* waitForIdentity(mounted, firstAddress, mainnet.id);
      mounted.connectedIdentities.length = 0;

      const switching = yield* Effect.forkChild(mounted.switchTo(optimism.id));
      yield* poll(() => expect.poll(() => switchNetwork).toHaveBeenCalled());
      yield* mounted.updateProvider(
        raw(
          { currentAddress: secondAddress, currentNetwork: "optimism" },
          { switchNetwork }
        )
      );
      published.resolve();
      expect(yield* Fiber.join(switching)).toBe(true);
      yield* waitForIdentity(mounted, secondAddress, optimism.id);

      expect(switchNetwork.mock.calls).toEqual([["optimism"]]);
      // Neither the old account on the new network nor the reverse was read.
      for (const identity of mounted.connectedIdentities) {
        expect([
          { address: firstAddress, chainId: mainnet.id },
          { address: secondAddress, chainId: optimism.id },
        ]).toContainEqual(identity);
      }
    })
  );

  it.live("counts the switch for a host that reports no network", () =>
    Effect.gen(function* () {
      const unnamed = (currentAddress: string) =>
        Struct.omit(raw({ currentAddress }, { switchNetwork }), [
          "currentNetwork",
        ]);
      const published = Promise.withResolvers<void>();
      const switchNetwork = vi.fn<
        SKRawExternalProviders["provider"]["switchNetwork"]
      >(() => published.promise);
      const mounted = yield* mountWallet(unnamed(firstAddress));
      yield* waitForIdentity(mounted, firstAddress, mainnet.id);

      // The switch brings another account, which the host does publish.
      const switching = yield* Effect.forkChild(
        mounted.switchTo("cosmoshub-4")
      );
      yield* poll(() => expect.poll(() => switchNetwork).toHaveBeenCalled());
      yield* mounted.updateProvider(unnamed("cosmos1second"));
      published.resolve();
      expect(yield* Fiber.join(switching)).toBe(true);
      yield* waitForWallet(mounted, {
        status: "connected",
        network: "cosmos",
        address: WalletAddress.make("cosmos1second"),
      });

      // It stays there as the host renders again.
      yield* mounted.updateProvider(unnamed("cosmos1second"));
      yield* Effect.sleep("50 millis");
      expect(mounted.wallet()).toMatchObject({ network: "cosmos" });
    })
  );

  it.live("is unsupported on a network the widget does not know", () =>
    Effect.gen(function* () {
      const mounted = yield* mountWallet(
        raw({ currentNetwork: "dogecoin" as SKNetwork })
      );
      yield* waitForUnsupported(mounted);

      yield* mounted.updateProvider(raw({}));
      yield* waitForIdentity(mounted, firstAddress, mainnet.id);
    })
  );

  it.live("asks the host once at a time and takes a rejection quietly", () =>
    Effect.gen(function* () {
      const closed = Promise.withResolvers<void>();
      const connect = vi.fn(() => closed.promise);
      const mounted = yield* mountWallet(
        raw({ currentAddress: "" }, { connect })
      );

      const first = yield* Effect.forkChild(mounted.connectHost, {
        startImmediately: true,
      });
      yield* mounted.connectHost;
      expect(connect).toHaveBeenCalledOnce();

      // The page of the button pressed goes, and its request with it.
      yield* Fiber.interrupt(first);
      yield* mounted.connectHost;
      expect(connect).toHaveBeenCalledOnce();

      closed.reject(new Error("The user closed the account list"));
      yield* Effect.sleep("1 millis");
      yield* mounted.connectHost;
      expect(connect).toHaveBeenCalledTimes(2);
      yield* waitForDisconnected(mounted);
    })
  );
});
