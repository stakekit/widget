import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { vi } from "vitest";

import type { Network } from "../../../src/domain/network/network.ts";
import type { ExternalProviderSnapshot } from "../../../src/services/config/external-provider-snapshot.ts";
import { InitParams } from "../../../src/services/config/init-params.ts";
import type { CurrentRef } from "../../../src/services/wallet/external-provider.ts";
import { getConfig as getMiscConfig } from "../../../src/services/wallet/internal/adapters/config.ts";
import { getConfig as getCosmosConfig } from "../../../src/services/wallet/internal/adapters/cosmos/config.ts";
import { getConfig as getSubstrateConfig } from "../../../src/services/wallet/internal/adapters/substrate/config.ts";
import {
  StellarWalletsKitPlatform,
  type StellarWalletsKitPlatformService,
} from "../../../src/services/wallet/internal/platform/stellar-wallets-kit-platform.ts";
import { WagmiOperations } from "../../../src/services/wallet/internal/platform/wagmi-operations.ts";
import {
  type WalletConnectPresentation,
  WalletConnectPresentationPlatform,
} from "../../../src/services/wallet/internal/platform/wallet-connect-presentation.ts";
import { WalletConnectProtocolPlatform } from "../../../src/services/wallet/internal/platform/wallet-connect-protocol.ts";
import { buildsEcosystemConnectors } from "../../../src/services/wallet/internal/runtime/connector-mode.ts";
import { makeWagmiActions } from "../../../src/services/wallet/internal/runtime/wagmi-actions.ts";
import {
  type BuildWagmiConfigOptions,
  buildWagmiConfig,
} from "../../../src/services/wallet/internal/runtime/wagmi-config.ts";
import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import { WalletIntegrationError } from "../../../src/services/wallet/wallet-errors.ts";
import { makeFakeExtension } from "../../support/fake-extension.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";
import { unusedWalletConnectProtocol } from "../../support/wallet-connect.ts";
import { stubWalletModal } from "../../support/wallet-modal.ts";

const unusedWalletConnectPresentation = {
  connect: () =>
    Effect.die(new Error("Connector construction must not open a QR dialog")),
} satisfies WalletConnectPresentation;

/**
 * Counts how often each connector chunk is evaluated. The gate exists so those
 * dynamic imports never happen, so the counters are the assertion that matters.
 */
const evaluated = vi.hoisted(() => ({
  cardanoConnector: 0,
  cosmosWallets: 0,
  stellarConnectorCalls: 0,
  substrateConnector: 0,
  tonConnector: 0,
  tronConnector: 0,
}));

vi.mock(
  "../../../src/services/wallet/internal/adapters/stellar/stellar-connector.ts",
  () => {
    return {
      getStellarConnectors: () => {
        evaluated.stellarConnectorCalls += 1;
        return {
          groupName: "Stellar",
          wallets: [],
        };
      },
    };
  }
);

vi.mock("../../../src/services/wallet/browser-environment.ts", () => ({
  isMobileWalletEnvironment: () => false,
  isWalletIframe: () => true,
}));

vi.mock(
  "../../../src/services/wallet/internal/adapters/substrate/substrate-connector.ts",
  () => {
    evaluated.substrateConnector += 1;

    return {
      getSubstrateConnectors: () =>
        Effect.succeed({ groupName: "Substrate", wallets: [] }),
    };
  }
);

vi.mock(
  "../../../src/services/wallet/internal/adapters/tron/tron-connector.ts",
  () => {
    evaluated.tronConnector += 1;

    return { getTronConnectors: () => ({ groupName: "Tron", wallets: [] }) };
  }
);

vi.mock(
  "../../../src/services/wallet/internal/adapters/cardano/cardano-connector.ts",
  () => {
    evaluated.cardanoConnector += 1;

    return {
      getCardanoConnectors: () => ({ groupName: "Cardano", wallets: [] }),
    };
  }
);

vi.mock(
  "../../../src/services/wallet/internal/adapters/ton/ton-connector.ts",
  () => {
    evaluated.tonConnector += 1;

    return { getTonConnectors: () => ({ groupName: "TON", wallets: [] }) };
  }
);

vi.mock(
  "../../../src/services/wallet/internal/adapters/cosmos/cosmos-wallets.ts",
  () => {
    evaluated.cosmosWallets += 1;

    return {
      getCosmosConnectors: () => ({ groupName: "Cosmos", wallets: [] }),
    };
  }
);

const cosmosNetworks = new Set<Network>(["cosmos"]);
const miscNetworks = new Set<Network>(["cardano", "ton", "tron"]);
const substrateNetworks = new Set<Network>(["polkadot"]);

type ConnectorModeInput = Parameters<typeof buildsEcosystemConnectors>[0];

const gateInput = (
  overrides: Partial<ConnectorModeInput> = {}
): ConnectorModeInput => ({
  hasCustomWalletList: false,
  hasExternalProviders: false,
  institutionalWallets: false,
  isLedgerDappBrowser: false,
  isSafe: false,
  ...overrides,
});

const emptyInitParams = {
  accountId: null,
  balanceId: null,
  network: null,
  pendingaction: null,
  tab: null,
  token: null,
  validator: null,
  yieldId: null,
} as const;

const externalProviders: CurrentRef<ExternalProviderSnapshot> = {
  current: {
    currentAddress: "0x0000000000000000000000000000000000000001",
    currentChain: 1,
    provider: {
      sendTransaction: async () => ({
        type: "success" as const,
        txHash: "transaction-hash",
      }),
      signMessage: async () => ({
        type: "success" as const,
        signature: "signature",
      }),
      switchChain: async () => undefined,
    },
    supportedChainIds: [1],
    type: "generic",
    borrow: false,
  },
};

const buildControllerEffect = (
  overrides: Partial<BuildWagmiConfigOptions> = {}
) =>
  Effect.gen(function* () {
    const buildActions = yield* makeWagmiActions;
    const queryParams = yield* Schema.decodeEffect(InitParams)(emptyInitParams);
    return yield* buildWagmiConfig(
      {
        chainIconMapping: undefined,
        disableInjectedProviderDiscovery: true,
        enabledNetworks: new Set(["ethereum", "cosmos", "polkadot", "tron"]),
        institutionalWallets: false,
        isLedgerLive: false,
        isSafe: false,
        persistPublicKey: () => Effect.void,
        queryParams,
        solana: null,
        tonConnectManifestUrl: undefined,
        walletCatalogue: "default",
        ...overrides,
      },
      buildActions,
      StellarWalletsKitPlatform.of({ load: () => Effect.succeed([]) }),
      WalletConnectPresentationPlatform.of({
        make: Effect.succeed(unusedWalletConnectPresentation),
      }),
      WalletConnectProtocolPlatform.of({
        make: Effect.succeed(unusedWalletConnectProtocol),
      }),
      stubWalletModal()
    );
  }).pipe(Effect.provide(WagmiOperations.layer));

const buildController = (overrides: Partial<BuildWagmiConfigOptions> = {}) =>
  Effect.scoped(buildControllerEffect(overrides));

const expectEcosystemConnectorsSkipped = (
  controller: Effect.Success<ReturnType<typeof buildController>>
) => {
  expect(controller.cosmosConfig.connector).toBeNull();
  expect(controller.substrateConfig.connector).toBeNull();
  expect(controller.miscConfig.connectors).toEqual([
    null,
    null,
    null,
    null,
    null,
  ]);
  expect(Object.keys(controller.cosmosConfig.cosmosChainsMap)).toEqual([
    "cosmos",
  ]);
  expect(Object.keys(controller.substrateConfig.substrateChainsMap)).toEqual([
    "polkadot",
  ]);
  expect(Object.keys(controller.miscConfig.miscChainsMap)).toEqual(["tron"]);
  expect(controller.wagmiConfig.connectors.length).toBeGreaterThan(0);
};

describe("ecosystem connector gate", () => {
  it("builds ecosystem connectors only for the default host and institutional wallets", () => {
    expect(buildsEcosystemConnectors(gateInput())).toBe(true);
    expect(
      buildsEcosystemConnectors(gateInput({ institutionalWallets: true }))
    ).toBe(true);
    expect(
      buildsEcosystemConnectors(gateInput({ hasExternalProviders: true }))
    ).toBe(false);
    expect(buildsEcosystemConnectors(gateInput({ isSafe: true }))).toBe(false);
    expect(
      buildsEcosystemConnectors(gateInput({ isLedgerDappBrowser: true }))
    ).toBe(false);
    expect(
      buildsEcosystemConnectors(gateInput({ hasCustomWalletList: true }))
    ).toBe(false);
  });

  it("keeps ecosystem connectors when institutional wallets outrank a dedicated connector mode", () => {
    expect(
      buildsEcosystemConnectors(
        gateInput({
          hasCustomWalletList: true,
          hasExternalProviders: true,
          institutionalWallets: true,
          isLedgerDappBrowser: true,
          isSafe: true,
        })
      )
    ).toBe(true);
  });

  it.live(
    "leaves the Substrate connector chunk unloaded while keeping its chain map",
    () =>
      Effect.gen(function* () {
        const before = evaluated.substrateConnector;
        const gated = yield* getSubstrateConfig({
          buildConnectors: false,
          enabledNetworks: substrateNetworks,
          walletConnectProtocol: unusedWalletConnectProtocol,
          runWalletEffect,
        });

        expect(gated.connector).toBeNull();
        expect(Object.keys(gated.substrateChainsMap)).toEqual(["polkadot"]);
        expect(gated.substrateChains).toHaveLength(1);
        expect(evaluated.substrateConnector).toBe(before);

        const open = yield* getSubstrateConfig({
          buildConnectors: true,
          enabledNetworks: substrateNetworks,
          walletConnectProtocol: unusedWalletConnectProtocol,
          runWalletEffect,
        });

        expect(open.connector).not.toBeNull();
        expect(open.substrateChainsMap).toEqual(gated.substrateChainsMap);
        expect(evaluated.substrateConnector).toBe(before + 1);
      })
  );

  it.live(
    "leaves the misc connector chunks unloaded while keeping its chain map",
    () =>
      Effect.gen(function* () {
        const before = {
          cardano: evaluated.cardanoConnector,
          ton: evaluated.tonConnector,
          tron: evaluated.tronConnector,
        };
        const miscOptions = {
          enabledNetworks: miscNetworks,
          runWalletEffect,
          walletConnectPresentation: unusedWalletConnectPresentation,
          walletConnectProtocol: unusedWalletConnectProtocol,
          solana: null,
          tonConnectManifestUrl: undefined,
          walletCatalogue: "default",
          walletModal: stubWalletModal(),
        } as const;
        const stellarWalletsKitPlatform = StellarWalletsKitPlatform.of({
          load: () => Effect.succeed([]),
        });
        const gated = yield* Effect.scoped(
          getMiscConfig({
            ...miscOptions,
            buildConnectors: false,
            stellarWalletsKitPlatform,
          })
        );

        expect(gated.connectors).toEqual([null, null, null, null, null]);
        expect(Object.keys(gated.miscChainsMap).sort()).toEqual([
          "cardano",
          "ton",
          "tron",
        ]);
        expect(gated.miscChains).toHaveLength(3);
        expect(evaluated.cardanoConnector).toBe(before.cardano);
        expect(evaluated.tonConnector).toBe(before.ton);
        expect(evaluated.tronConnector).toBe(before.tron);

        const open = yield* Effect.scoped(
          getMiscConfig({
            ...miscOptions,
            buildConnectors: true,
            stellarWalletsKitPlatform,
          })
        );

        expect(open.connectors.filter((value) => value !== null)).toHaveLength(
          3
        );
        expect(open.miscChainsMap).toEqual(gated.miscChainsMap);
        expect(evaluated.cardanoConnector).toBe(before.cardano + 1);
        expect(evaluated.tonConnector).toBe(before.ton + 1);
        expect(evaluated.tronConnector).toBe(before.tron + 1);
      })
  );

  it.live(
    "leaves the Cosmos wallets unloaded while keeping its chain map",
    () =>
      Effect.gen(function* () {
        const before = evaluated.cosmosWallets;
        const cosmosOptions = {
          enabledNetworks: cosmosNetworks,
          persistPublicKey: async () => undefined,
          walletConnectProtocol: unusedWalletConnectProtocol,
          runWalletEffect,
        } as const;
        const gated = yield* getCosmosConfig({
          ...cosmosOptions,
          buildConnectors: false,
        });

        expect(gated.connector).toBeNull();
        expect(Object.keys(gated.cosmosChainsMap)).toEqual(["cosmos"]);
        expect(gated.cosmosWagmiChains).toHaveLength(1);
        expect(evaluated.cosmosWallets).toBe(before);

        const open = yield* getCosmosConfig({
          ...cosmosOptions,
          buildConnectors: true,
        });

        expect(open.connector).not.toBeNull();
        expect(open.cosmosChainsMap).toEqual(gated.cosmosChainsMap);
        expect(evaluated.cosmosWallets).toBe(before + 1);
      }).pipe(Effect.scoped)
  );

  it.live("loads Stellar Wallets Kit only for enabled mainnet topology", () =>
    Effect.gen(function* () {
      const before = evaluated.stellarConnectorCalls;
      const stellarWalletsKitPlatform = StellarWalletsKitPlatform.of({
        load: () => Effect.succeed([]),
      });
      const miscOptions = {
        enabledNetworks: new Set<Network>(["stellar"]),
        runWalletEffect,
        walletConnectPresentation: unusedWalletConnectPresentation,
        walletConnectProtocol: unusedWalletConnectProtocol,
        solana: null,
        tonConnectManifestUrl: undefined,
        walletCatalogue: "default",
        walletModal: stubWalletModal(),
      } as const;

      const gated = yield* Effect.scoped(
        getMiscConfig({
          ...miscOptions,
          buildConnectors: false,
          stellarWalletsKitPlatform,
        })
      );
      expect(gated.connectors).toEqual([null, null, null, null, null]);
      expect(evaluated.stellarConnectorCalls).toBe(before);

      const open = yield* Effect.scoped(
        getMiscConfig({
          ...miscOptions,
          buildConnectors: true,
          stellarWalletsKitPlatform,
        })
      );
      expect(open.connectors[4]).not.toBeNull();
      expect(evaluated.stellarConnectorCalls).toBe(before + 1);
    })
  );

  it.live(
    "keeps other misc adapters when Stellar Wallets Kit initialization fails",
    () =>
      Effect.gen(function* () {
        const stellarWalletsKitPlatform = StellarWalletsKitPlatform.of({
          load: () =>
            Effect.fail(
              new WalletIntegrationError({
                message: "Stellar Wallets Kit unavailable",
                operation: "stellar-wallets-kit-load",
              })
            ),
        } satisfies StellarWalletsKitPlatformService);

        const result = yield* Effect.scoped(
          getMiscConfig({
            buildConnectors: true,
            enabledNetworks: new Set<Network>(["stellar", "tron"]),
            stellarWalletsKitPlatform,
            runWalletEffect,
            walletConnectProtocol: unusedWalletConnectProtocol,
            solana: null,
            tonConnectManifestUrl: undefined,
            walletCatalogue: "default",
            walletModal: stubWalletModal(),
          })
        );

        expect(result.connectors[0]).not.toBeNull();
        expect(result.connectors[4]).toBeNull();
        expect(Object.keys(result.miscChainsMap).sort()).toEqual([
          "stellar",
          "tron",
        ]);
      })
  );

  it.effect("skips ecosystem connectors in external provider mode", () =>
    Effect.gen(function* () {
      expectEcosystemConnectorsSkipped(
        yield* buildController({
          externalProviders,
        })
      );
    })
  );

  it.effect("skips ecosystem connectors in Safe mode", () =>
    Effect.gen(function* () {
      const controller = yield* buildController({ isSafe: true });

      expect(controller.safeConnector).not.toBeNull();
      expectEcosystemConnectorsSkipped(controller);
    })
  );

  it.effect("skips ecosystem connectors for a captured Ledger generation", () =>
    Effect.gen(function* () {
      const controller = yield* buildController({ isLedgerLive: true });

      expect(controller.ledgerLiveConnector).not.toBeNull();
      expectEcosystemConnectorsSkipped(controller);
    })
  );

  it.effect("skips ecosystem connectors for a custom Wallet List", () =>
    Effect.gen(function* () {
      expectEcosystemConnectorsSkipped(
        yield* buildController({
          walletListFactory: () => [
            {
              groupName: "Custom",
              wallets: [
                () => ({
                  availability: { _tag: "Remote" },
                  chainGroup: { iconUrl: "", id: "custom", title: "Custom" },
                  createConnector: (() => () => ({})) as never,
                  iconBackground: "#fff",
                  iconUrl: "",
                  id: "custom",
                  name: "Custom",
                }),
              ],
            },
          ],
        })
      );
    })
  );

  it.live("ends a declined connect to an announced wallet as cancelled", () =>
    Effect.gen(function* () {
      const controller = yield* buildControllerEffect({
        disableInjectedProviderDiscovery: false,
      });
      const connectAnnounced = (cause: Error) => {
        const rdns = `wallet.${crypto.randomUUID()}`;
        window.dispatchEvent(
          new CustomEvent("eip6963:announceProvider", {
            detail: {
              info: {
                icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>",
                name: rdns,
                rdns,
                uuid: crypto.randomUUID(),
              },
              provider: {
                on: () => {},
                removeListener: () => {},
                request: async ({ method }: { readonly method: string }) => {
                  if (method === "eth_requestAccounts") throw cause;
                  return [];
                },
              },
            },
          })
        );
        const connector = controller.wagmiConfig.connectors.find(
          ({ id }) => id === rdns
        );
        if (!connector) throw new Error("The wallet was not discovered");
        return Effect.promise(() =>
          connector.connect().then(
            () => undefined,
            (error: unknown) => error
          )
        );
      };

      expect(
        isWalletRejection(yield* connectAnnounced(new Error("User denied")))
      ).toBe(true);
      const failure = new Error("The wallet is locked");
      expect(yield* connectAnnounced(failure)).toBe(failure);
    }).pipe(Effect.scoped)
  );

  it.live("releases an announced wallet with the configuration", () =>
    Effect.gen(function* () {
      const extension = makeFakeExtension({ accounts: [] });
      const rdns = `wallet.${crypto.randomUUID()}`;
      const announce = () =>
        window.dispatchEvent(
          new CustomEvent("eip6963:announceProvider", {
            detail: {
              info: {
                icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>",
                name: rdns,
                rdns,
                uuid: crypto.randomUUID(),
              },
              provider: extension.provider,
            },
          })
        );

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* buildControllerEffect({
            disableInjectedProviderDiscovery: false,
          });
          announce();
          yield* Effect.sleep("20 millis");
          expect(extension.listeners()).toBeGreaterThan(0);
        })
      );
      expect(extension.listeners()).toBe(0);

      // The wallet can answer after the configuration ended.
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* buildControllerEffect({
            disableInjectedProviderDiscovery: false,
          });
          announce();
        })
      );
      yield* Effect.sleep("20 millis");
      expect(extension.listeners()).toBe(0);
    })
  );

  it.live("starts no wallet when the Solana wallets cannot load", () =>
    Effect.gen(function* () {
      const failure = new WalletIntegrationError({
        message: "Could not load Solana wallet support",
        operation: "load-solana",
      });
      const walletListFactory = vi.fn(() => []);

      const error = yield* buildController({
        solana: Effect.fail(failure),
        walletListFactory,
      }).pipe(Effect.flip);

      expect(error).toBe(failure);
      expect(walletListFactory).not.toHaveBeenCalled();
    })
  );

  it.live("adds each provider once from cumulative MIPD announcements", () =>
    Effect.gen(function* () {
      const connectorIds = yield* Effect.scoped(
        Effect.gen(function* () {
          const controller = yield* buildControllerEffect({
            disableInjectedProviderDiscovery: false,
          });
          const announce = (rdns: string, uuid: string) =>
            window.dispatchEvent(
              new CustomEvent("eip6963:announceProvider", {
                detail: {
                  info: {
                    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>",
                    name: rdns,
                    rdns,
                    uuid,
                  },
                  provider: { request: async () => null },
                },
              })
            );

          yield* Effect.sync(() => announce("wallet.a", crypto.randomUUID()));
          yield* Effect.sync(() => announce("wallet.b", crypto.randomUUID()));

          return controller.wagmiConfig.connectors.map(
            (connector) => connector.id
          );
        })
      );

      expect(connectorIds.filter((id) => id === "wallet.a")).toHaveLength(1);
      expect(connectorIds.filter((id) => id === "wallet.b")).toHaveLength(1);
    })
  );

  it.effect("gives only the networks the host mapped its icons", () =>
    Effect.gen(function* () {
      const iconUrl = "https://host.test/eth.svg";
      const plain = yield* buildController();
      const mapped = yield* buildController({
        chainIconMapping: { ethereum: iconUrl },
      });

      const [ethereum, ...others] = mapped.wagmiConfig.chains;
      expect(ethereum).toMatchObject({ id: 1, iconUrl });
      expect(others).toEqual(plain.wagmiConfig.chains.slice(1));
    })
  );

  it.effect("still builds ecosystem connectors for a default host", () =>
    Effect.gen(function* () {
      const controller = yield* buildController();

      expect(controller.cosmosConfig.connector).not.toBeNull();
      expect(controller.substrateConfig.connector).not.toBeNull();
      expect(
        controller.miscConfig.connectors.filter((value) => value !== null)
      ).toHaveLength(1);
    })
  );
});
