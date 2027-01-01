import type { Connection } from "@solana/web3.js";
import type { Connector } from "@wagmi/core";
import { Array as EArray, Effect, Fiber, FiberSet, Predicate } from "effect";
import { createStore, type Store as MipdStore } from "mipd";
import { type Chain, mainnet } from "viem/chains";

import type { EnabledWalletNetworks } from "../../../../domain/wallet/models.ts";
import type { WalletNetwork } from "../../../../domain/wallet/network.ts";
import {
  applyWalletPolicy,
  type WalletPolicy,
} from "../../../../domain/wallet/wallet-policy.ts";
import { evmChainGroup } from "../../../../services/wallet/evm-chain-group.ts";
import { config } from "../../../../shared/config/widget-defaults.ts";
import type { ExternalProviderSnapshot } from "../../../config/external-provider-snapshot.ts";
import type { HostProfile } from "../../../config/host-profile.ts";
import type { InitParams } from "../../../config/init-params.ts";
import type { WidgetConfig } from "../../../config/widget-config-model.ts";
import type { WidgetPersistence } from "../../../persistence/widget-persistence.ts";
import type { CurrentRef } from "../../external-provider.ts";
import {
  connectorsForWallets,
  type Chain as WalletChain,
  type WalletDescriptor,
  type WalletList,
} from "../../wallet-descriptors.ts";
import type { WalletIntegrationError } from "../../wallet-errors.ts";
import type { WalletModal } from "../../wallet-modal.ts";
import { getConfig as getMiscConfig } from "../adapters/config.ts";
import { getConfig as getCosmosConfig } from "../adapters/cosmos/config.ts";
import { getConfig as getEvmConfig } from "../adapters/evm/config.ts";
import { withConnectDeclines } from "../adapters/evm/decline.ts";
import { announcedWalletAvailability } from "../adapters/evm/injected-availability.ts";
import { injectedConnector } from "../adapters/evm/injected-connector.ts";
import { externalProviderConnector } from "../adapters/external-provider/index.ts";
import { getConfig as getLedgerLiveConfig } from "../adapters/ledger/config.ts";
import { pageLoaded } from "../adapters/page-loaded.ts";
import { getConfig as getSafeConnector } from "../adapters/safe/config.ts";
import { getConfig as getSubstrateConfig } from "../adapters/substrate/config.ts";
import {
  acquireWagmiConfig,
  omitEnsUniversalResolver,
} from "../platform/scoped-wagmi-config.ts";
import type { StellarWalletsKitPlatformService } from "../platform/stellar-wallets-kit-platform.ts";
import { walletConnectPageClients } from "../platform/wallet-connect-page-clients.ts";
import type { WalletConnectPresentationPlatform } from "../platform/wallet-connect-presentation.ts";
import type { WalletConnectProtocolPlatform } from "../platform/wallet-connect-protocol.ts";
import { makeWagmiStorage } from "../platform/wallet-storage.ts";
import { buildsEcosystemConnectors } from "./connector-mode.ts";
import type { RunWalletEffect } from "./effect-runner.ts";
import { withHostIcon } from "./network-icon.ts";
import type {
  SolanaWalletDescriptor,
  SolanaWallets,
} from "./solana-runtime.ts";
import type { makeWagmiActions } from "./wagmi-actions.ts";

type MipdProviders = ReturnType<MipdStore["getProviders"]>;

export const getUnseenMipdProviders = ({
  connectors,
  providers,
  walletPolicy = {},
}: {
  readonly connectors: ReadonlyArray<Pick<Connector, "id">>;
  readonly providers: MipdProviders;
  readonly walletPolicy?: WalletPolicy;
}) => {
  const existingIds = new Set(connectors.map((connector) => connector.id));

  const unseen = EArray.dedupeWith(
    providers,
    (first, second) => first.info.rdns === second.info.rdns
  ).filter((provider) => !existingIds.has(provider.info.rdns));

  return applyWalletPolicy(
    [
      {
        groupName: "Injected",
        wallets: unseen.map((provider) => ({
          id: provider.info.rdns,
          provider,
        })),
      },
    ],
    walletPolicy
  ).flatMap((group) => group.wallets.map(({ provider }) => provider));
};

export const scopedMipdSubscription = ({
  initialProviders,
  publish,
  subscribe,
}: {
  readonly initialProviders: MipdProviders;
  readonly publish: (providers: MipdProviders) => void;
  readonly subscribe: (
    onProviders: (providers: MipdProviders) => void
  ) => () => void;
}) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      let isActive = true;
      const publishWhileActive = (providers: MipdProviders) => {
        if (isActive) {
          publish(providers);
        }
      };

      publishWhileActive(initialProviders);
      const unsubscribe = subscribe(publishWhileActive);

      return () => {
        isActive = false;
        unsubscribe();
      };
    }),
    (dispose) => Effect.sync(dispose)
  ).pipe(Effect.asVoid);

// Built from the wallet config snapshot, which carries unset settings as
// `undefined`.
export type BuildWagmiConfigOptions = {
  disableInjectedProviderDiscovery: boolean;
  mapWalletFn?: WidgetConfig["mapWalletFn"];
  externalProviders?: CurrentRef<ExternalProviderSnapshot> | undefined;
  enabledNetworks: EnabledWalletNetworks;
  walletListFactory?: ((chains: Chain[]) => WalletList) | undefined;
  isLedgerLive: boolean;
  isSafe: boolean;
  chainIconMapping: WidgetConfig["chainIconMapping"];
  institutionalWallets: boolean;
  walletCatalogue: HostProfile["walletCatalogue"];
  /**
   * Solana's wallets, still loading while the other families load; absent
   * when the Wallet Topology offers none.
   */
  solana: Effect.Effect<SolanaWallets, WalletIntegrationError> | null;
  walletPolicy?: WalletPolicy | undefined;
  persistPublicKey: WidgetPersistence["Service"]["upsertStoredPublicKey"];
  queryParams: InitParams;
  tonConnectManifestUrl: string | undefined;
};

const recoverEcosystemAdapter = <A, R>(
  ecosystem: "cosmos" | "misc" | "substrate",
  effect: Effect.Effect<A, WalletIntegrationError, R>
) =>
  effect.pipe(
    Effect.catch((cause) =>
      Effect.logError("Ecosystem wallet adapter failed").pipe(
        Effect.annotateLogs({
          cause,
          ecosystem,
          event: "ecosystem_wallet_adapter_failed",
        }),
        Effect.as(null)
      )
    )
  );

export const buildWagmiConfig = (
  opts: BuildWagmiConfigOptions,
  buildActions: Effect.Success<typeof makeWagmiActions>,
  stellarWalletsKitPlatform: StellarWalletsKitPlatformService,
  walletConnectPresentationPlatform: WalletConnectPresentationPlatform["Service"],
  walletConnectProtocolPlatform: WalletConnectProtocolPlatform["Service"],
  walletModal: WalletModal["Service"]
) =>
  Effect.gen(function* () {
    const runWalletEffect: RunWalletEffect =
      yield* FiberSet.makeRuntimePromise();
    const walletConnectPresentation =
      yield* walletConnectPresentationPlatform.make;
    const walletConnectProtocol = yield* walletConnectProtocolPlatform.make;

    const buildConnectors = buildsEcosystemConnectors({
      hasCustomWalletList: !!opts.walletListFactory,
      hasExternalProviders: !!opts.externalProviders,
      institutionalWallets: opts.institutionalWallets,
      isLedgerDappBrowser: opts.isLedgerLive,
      isSafe: opts.isSafe,
    });
    const [evmConfig, cosmosConfig, miscConfig, substrateConfig] =
      yield* Effect.all(
        [
          getEvmConfig({
            enabledNetworks: opts.enabledNetworks,
            institutionalWallets: opts.institutionalWallets,
            walletCatalogue: opts.walletCatalogue,
            walletConnectPresentation,
            runWalletEffect,
            walletConnectProvider: walletConnectPageClients.evmProvider,
            walletModal,
          }),
          recoverEcosystemAdapter(
            "cosmos",
            getCosmosConfig({
              buildConnectors,
              enabledNetworks: opts.enabledNetworks,
              walletConnectProtocol,
              runWalletEffect,
              persistPublicKey: (input) =>
                runWalletEffect(opts.persistPublicKey(input)),
            })
          ),
          recoverEcosystemAdapter(
            "misc",
            getMiscConfig({
              buildConnectors,
              enabledNetworks: opts.enabledNetworks,
              hostTakesUnsignedPayloads:
                opts.externalProviders?.current.type === "raw",
              stellarWalletsKitPlatform,
              runWalletEffect,
              walletConnectProtocol,
              solana: opts.solana,
              walletCatalogue: opts.walletCatalogue,
              tonConnectManifestUrl: opts.tonConnectManifestUrl,
              walletModal,
            })
          ),
          recoverEcosystemAdapter(
            "substrate",
            getSubstrateConfig({
              buildConnectors,
              enabledNetworks: opts.enabledNetworks,
              walletConnectProtocol,
              runWalletEffect,
            })
          ),
          // The start fails here, before wagmi sets up any connector.
          opts.solana ?? Effect.void,
        ] as const,
        { concurrency: "unbounded" }
      );
    const cosmos = cosmosConfig ?? {
      cosmosChainsMap: {},
      cosmosWagmiChains: [],
      connector: null,
    };
    const misc = miscConfig ?? {
      miscChainsMap: {},
      miscChains: [],
      connectors: [null, null, null, null, null],
    };
    const substrate = substrateConfig ?? {
      substrateChainsMap: {},
      substrateChains: [],
      connector: null,
    };
    const ledgerLiveConnector = yield* getLedgerLiveConfig({
      enabledChainsMap: {
        evm: evmConfig.evmChainsMap,
        cosmos: cosmos.cosmosChainsMap,
        misc: misc.miscChainsMap,
        substrate: substrate.substrateChainsMap,
      },
      isLedgerDappBrowser: opts.isLedgerLive,
      queryParams: opts.queryParams,
      runWalletEffect,
    });
    const safeConnector = yield* opts.isSafe
      ? getSafeConnector
      : Effect.succeed(null);
    const val = {
      enabledNetworks: opts.enabledNetworks,
      evmConfig,
      isLedgerLive: opts.isLedgerLive,
      cosmosConfig: cosmos,
      miscConfig: misc,
      substrateConfig: substrate,
      ledgerLiveConnector,
      safeConnector,
      queryParams: opts.queryParams,
    };
    const configuredChainsMap: Partial<
      Record<
        WalletNetwork,
        { readonly network: WalletNetwork; readonly wagmiChain: WalletChain }
      >
    > = {
      ...evmConfig.evmChainsMap,
      ...cosmos.cosmosChainsMap,
      ...misc.miscChainsMap,
      ...substrate.substrateChainsMap,
    };

    // Wallet State shows each connector's chains as these.
    const chains: WalletChain[] = Object.values(configuredChainsMap).map(
      (entry) => withHostIcon(entry, opts.chainIconMapping)
    );

    const chainsWithoutEnsProfileLookups = chains.map(omitEnsUniversalResolver);
    const hasConfiguredWalletNetworks =
      chainsWithoutEnsProfileLookups.length > 0;
    const wagmiChains: [WalletChain, ...WalletChain[]] = EArray.isArrayNonEmpty(
      chainsWithoutEnsProfileLookups
    )
      ? chainsWithoutEnsProfileLookups
      : [omitEnsUniversalResolver(mainnet)];

    const multiInjectedProviderDiscovery =
      !opts.disableInjectedProviderDiscovery &&
      !opts.externalProviders &&
      !val.ledgerLiveConnector &&
      !val.safeConnector &&
      opts.walletCatalogue !== "porto";
    const solanaConnectorMode =
      !!val.miscConfig.miscChainsMap.solana &&
      !opts.externalProviders &&
      !val.safeConnector &&
      !ledgerLiveConnector &&
      !opts.walletListFactory;

    const connectorOptions = {
      appName: config.appName,
      appIcon: config.appIcon,
      projectId: config.walletConnectV2.projectId,
    } as const;

    const customizeWalletList = (input: WalletList): WalletList => {
      const available = input.map((group) => ({
        groupName: group.groupName,
        wallets: group.wallets.map((createWalletFn) => {
          const wallet = createWalletFn(connectorOptions);

          return { createWalletFn, id: wallet.id };
        }),
      }));
      const customized = applyWalletPolicy(available, opts.walletPolicy ?? {});

      return customized.map((group) => ({
        ...group,
        wallets: group.wallets.map(
          ({ createWalletFn }): WalletList[number]["wallets"][number] =>
            (walletDetails) => {
              const originalWallet = createWalletFn(walletDetails);
              const wallet = opts.mapWalletFn
                ? ({
                    ...originalWallet,
                    ...opts.mapWalletFn({
                      iconBackground: originalWallet.iconBackground,
                      iconUrl: originalWallet.iconUrl,
                      id: originalWallet.id,
                      name: originalWallet.name,
                    }),
                  } satisfies WalletDescriptor)
                : originalWallet;

              return {
                ...wallet,
                createConnector: (walletDetails) => (connectorConfig) =>
                  wallet.createConnector(walletDetails)({
                    ...connectorConfig,
                    chains:
                      wallet.chainGroup.id === evmChainGroup.id &&
                      EArray.isArrayNonEmpty(evmConfig.evmChains)
                        ? evmConfig.evmChains
                        : connectorConfig.chains,
                  }),
              };
            }
        ),
      }));
    };

    const rawWalletList: WalletList = (() => {
      if (!hasConfiguredWalletNetworks) return [];

      if (evmConfig.institutionalWallets) {
        return [
          {
            groupName: "Primary",
            wallets: evmConfig.institutionalWallets.primaryWallets,
          },
          {
            groupName: "Other",
            wallets: evmConfig.institutionalWallets.otherWallets,
          },
          ...misc.connectors.filter(Predicate.isNotNull),
        ];
      }

      if (opts.externalProviders) {
        return [
          externalProviderConnector(opts.externalProviders, runWalletEffect),
        ];
      }

      if (val.safeConnector) {
        return [val.safeConnector];
      }

      if (ledgerLiveConnector) {
        return [ledgerLiveConnector];
      }

      if (opts.walletListFactory) {
        return opts.walletListFactory(chains);
      }

      return [
        evmConfig.connector,
        cosmos.connector,
        substrate.connector,
        ...misc.connectors,
      ]
        .filter(Predicate.isNotNull)
        .filter((value) => value.wallets.length > 0);
    })();
    const walletList = customizeWalletList(rawWalletList);
    const connectors =
      walletList.length > 0
        ? connectorsForWallets(walletList, connectorOptions)
        : [];

    const queryNetwork = val.queryParams.network;
    const queryParamsInitChainId = queryNetwork
      ? configuredChainsMap[queryNetwork]?.wagmiChain.id
      : undefined;

    const wagmiConfig = yield* acquireWagmiConfig({
      // Wagmi requires one transport chain even when the project has no Wallet
      // Networks. The fallback is absent from every adapter map and connector.
      chains: wagmiChains,
      connectors,
      // The host owns external-provider connection state. Hydrating Wagmi's
      // persisted connector can restore a connector from another topology
      // before the external provider synchronizer establishes its connection.
      storage: opts.externalProviders ? null : makeWagmiStorage(),
    });

    if (multiInjectedProviderDiscovery && evmConfig.evmChains.length > 0) {
      const mipdStore = createStore();

      yield* scopedMipdSubscription({
        initialProviders: mipdStore.getProviders(),
        publish: (providers) => {
          wagmiConfig._internal.connectors.setState((prev) => {
            const unseenProviders = getUnseenMipdProviders({
              connectors: prev,
              providers,
              walletPolicy: opts.walletPolicy ?? {},
            });

            return [
              ...prev,
              ...unseenProviders.map((provider, index) => ({
                ...wagmiConfig._internal.connectors.setup(
                  withConnectDeclines(
                    injectedConnector({
                      target: {
                        ...provider.info,
                        id: provider.info.rdns,
                        provider: provider.provider,
                      },
                    })
                  )
                ),
                walletDetails: {
                  availability: announcedWalletAvailability({
                    rdns: provider.info.rdns,
                    store: mipdStore,
                  }),
                  chainGroup: evmChainGroup,
                  groupIndex: 0,
                  groupName: "Installed",
                  iconBackground: "transparent",
                  iconUrl: provider.info.icon,
                  id: provider.info.rdns,
                  index,
                  name: provider.info.name,
                  rdns: provider.info.rdns,
                },
              })),
            ];
          });
        },
        subscribe: (onProviders) => {
          const unsubscribe = mipdStore.subscribe(onProviders);

          return () => {
            unsubscribe();
            mipdStore.destroy();
          };
        },
      });
    }

    // Cardano wallets announce nothing when they inject late: list the ones
    // the page has once it loaded, without holding up the other wallets.
    const listLateCardanoWallets = pageLoaded.pipe(
      Effect.andThen(
        Effect.promise(() => import("../adapters/cardano/cardano-connector.ts"))
      ),
      Effect.map(({ getCardanoConnectors }) => {
        const group = getCardanoConnectors({ runWalletEffect });
        const listed = new Set(wagmiConfig.connectors.map(({ id }) => id));
        const late = connectorsForWallets(
          customizeWalletList([
            {
              ...group,
              wallets: group.wallets.filter(
                (wallet) => !listed.has(wallet(connectorOptions).id)
              ),
            },
          ]),
          connectorOptions
        );
        if (late.length === 0) return;
        wagmiConfig._internal.connectors.setState((current) => [
          ...current,
          ...late.map((connector) =>
            wagmiConfig._internal.connectors.setup(connector)
          ),
        ]);
      })
    );
    const lateListing =
      buildConnectors && misc.miscChainsMap.cardano
        ? yield* listLateCardanoWallets.pipe(
            Effect.forkScoped,
            Effect.map((listing) => Effect.asVoid(Fiber.await(listing)))
          )
        : Effect.void;

    const actions = buildActions({ config: wagmiConfig });
    /** None for a wallet the Wallet Policy filters. */
    const createSolanaConnector = Effect.fn("createSolanaConnector")(function* (
      wallet: SolanaWalletDescriptor,
      connection: Connection
    ) {
      const { getSolanaConnectors } = yield* Effect.promise(
        () => import("../adapters/solana/solana-connector.ts")
      );
      const solanaGroup = getSolanaConnectors({
        connection,
        runWalletEffect,
        walletCatalogue: opts.walletCatalogue,
        walletModal,
        wallets: [wallet],
      });
      const dynamicWalletList = customizeWalletList([solanaGroup]);
      return EArray.head(
        connectorsForWallets(dynamicWalletList, connectorOptions)
      );
    });

    return {
      ...val,
      actions,
      createSolanaConnector,
      lateListing,
      solanaConnectorMode,
      wagmiConfig,
      queryParamsInitChainId,
    };
  });

export type WalletController = Effect.Success<
  ReturnType<typeof buildWagmiConfig>
>;
