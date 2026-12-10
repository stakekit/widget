import { Effect } from "effect";

import type { WalletAddress } from "../../../../../domain/identity/identifiers.ts";
import type { Network } from "../../../../../domain/network/network.ts";
import {
  type WalletCosmosNetwork,
  walletCosmosNetworks,
} from "../../../../../domain/wallet/network.ts";
import type { Chain, WalletList } from "../../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../../wallet-errors.ts";
import type { WalletConnectProtocol } from "../../platform/wallet-connect-protocol.ts";
import type { RunWalletEffect } from "../../runtime/effect-runner.ts";
import type {
  CosmosChainEntry,
  CosmosChain,
  CosmosChainsMap,
} from "./chains.ts";
import { getWagmiChain } from "./chains/index.ts";
import type { CosmosConnectorsOptions } from "./cosmos-wallets.ts";

const loadCosmosConnector = Effect.fn("loadCosmosConnector")(function* (
  options: Omit<CosmosConnectorsOptions, "lifetime">
) {
  const cosmosWallets = yield* Effect.tryPromise({
    try: () => import("./cosmos-wallets.ts"),
    catch: (cause) =>
      new WalletIntegrationError({
        cause,
        message: "Could not import cosmos wallets",
        operation: "cosmos-wallets-import",
      }),
  }).pipe(
    Effect.catch((error) =>
      Effect.logError("Cosmos wallet connector failed to load").pipe(
        Effect.annotateLogs({
          cause: error,
          event: "cosmos_wallet_connector_failed",
          operation: error.operation,
        }),
        Effect.as(null)
      )
    )
  );
  if (!cosmosWallets) return null;

  // The extension wallets listen on the page until the Wallet Runtime closes.
  const lifetime = yield* Effect.abortSignal;
  return cosmosWallets.getCosmosConnectors({ ...options, lifetime });
});

const makeCosmosChainEntry = <Key extends WalletCosmosNetwork>(
  network: Key,
  chain: CosmosChain
): CosmosChainEntry<Key> => ({
  type: "cosmos",
  network,
  chain,
  wagmiChain: getWagmiChain(chain),
});

const setCosmosChainEntry = <Key extends WalletCosmosNetwork>(
  map: { [Network in Key]?: CosmosChainEntry<Network> },
  entry: CosmosChainEntry<Key>
) => {
  map[entry.network] = entry;
};

const queryFn = ({
  buildConnectors,
  enabledNetworks,
  persistPublicKey,
  walletConnectProtocol,
  runWalletEffect,
}: {
  buildConnectors: boolean;
  enabledNetworks: ReadonlySet<Network>;
  walletConnectProtocol: WalletConnectProtocol;
  runWalletEffect: RunWalletEffect;
  persistPublicKey: (input: {
    readonly address: WalletAddress;
    readonly publicKey: string;
  }) => Promise<void>;
}) =>
  Effect.gen(function* () {
    const networks = enabledNetworks;
    const chainsToUse = walletCosmosNetworks.filter((chain) =>
      networks.has(chain)
    );

    if (!chainsToUse.length) {
      return {
        cosmosChainsMap: {},
        cosmosWagmiChains: [],
        connector: null,
      } satisfies {
        cosmosChainsMap: Partial<CosmosChainsMap>;
        cosmosWagmiChains: Chain[];
        connector: WalletList[number] | null;
      };
    }

    const registry = yield* Effect.tryPromise({
      try: () => import("./chains/chain-registry.ts"),
      catch: (cause) =>
        new WalletIntegrationError({
          cause,
          message: "Could not import cosmos chain registry",
          operation: "cosmos-chain-registry-import",
        }),
    });
    const chainsToUseSet = new Set(chainsToUse);

    const cosmosChainsMap: Partial<CosmosChainsMap> = {};
    for (const next of registry.cosmosRegistryChains) {
      const network = registry.registryIdsToSKCosmosNetworks[next.chainId];
      if (network && chainsToUseSet.has(network)) {
        setCosmosChainEntry(
          cosmosChainsMap,
          makeCosmosChainEntry(network, next)
        );
      }
    }

    const cosmosWagmiChains = Object.values(cosmosChainsMap).map(
      (value) => value.wagmiChain
    );

    if (!buildConnectors) {
      return { cosmosChainsMap, cosmosWagmiChains, connector: null };
    }

    const connector = yield* loadCosmosConnector({
      cosmosChainsMap,
      persistPublicKey,
      walletConnectProtocol,
      runWalletEffect,
    });

    return {
      cosmosChainsMap,
      cosmosWagmiChains,
      connector: cosmosWagmiChains.length ? connector : null,
    };
  });

export const getConfig = (opts: Parameters<typeof queryFn>[0]) =>
  queryFn(opts).pipe(
    Effect.mapError(
      (cause) =>
        new WalletIntegrationError({
          cause,
          message: "Could not get cosmos config",
          operation: "cosmos-config",
        })
    )
  );
