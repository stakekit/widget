/**
 * The Cosmos chain data the widget ships, built from the pinned
 * `chain-registry` package. `generate-cosmos-chains.ts` writes it to
 * `src/generated/`; the committed files must equal what these build.
 */
import { assetLists, chains as registryChains } from "chain-registry";

import {
  getProtocolChainIdentity,
  walletCosmosNetworks,
} from "../../src/domain/wallet/network.ts";
import type { CosmosChain } from "../../src/services/wallet/internal/adapters/cosmos/chains.ts";
import type { KeplrChainInfo } from "../../src/services/wallet/internal/adapters/cosmos/chains/keplr-chain-info.ts";
import { toKeplrChainInfo } from "./keplr-chain-info.ts";
import {
  decodeRegistryChain,
  nativeAssets,
  type RegistryChain,
} from "./registry-chain.ts";

const supportedChainIds = new Set<string>(
  walletCosmosNetworks.map(
    (network) => getProtocolChainIdentity(network).chainId
  )
);

/** The registry's entries for the supported networks' chains, decoded. */
const supportedChains: ReadonlyArray<RegistryChain> = registryChains
  .filter(
    (chain) =>
      chain.chainId !== undefined && supportedChainIds.has(chain.chainId)
  )
  .map((chain) => decodeRegistryChain(chain));

/** Picker names that differ from the capitalized registry name. */
const pickerNames: Readonly<Record<string, string>> = {
  "crypto-org-chain-mainnet-1": "Cronos POS Chain",
  "laozi-mainnet": "Band Chain",
  "secret-4": "Secret Network",
  "fetchhub-4": "Fetch.AI",
  "irishub-2": "IRISnet",
  "gravity-bridge-3": "Gravity Bridge",
  "cosmoshub-4": "Cosmos",
  "mantra-1": "Mantra",
};

const toWalletChain = (chain: RegistryChain): CosmosChain => {
  const logoUrl = chain.logoURIs?.png ?? chain.logoURIs?.svg;
  return {
    chainId: chain.chainId,
    chainName: chain.chainName,
    pickerName:
      pickerNames[chain.chainId] ??
      chain.chainName.charAt(0).toUpperCase() + chain.chainName.slice(1),
    ...(logoUrl === undefined ? {} : { logoUrl }),
    rpcUrls: chain.apis?.rpc?.map(({ address }) => address) ?? [],
  };
};

/**
 * One wallet chain per supported network the registry lists, by picker name.
 * The order compares in English, so it does not depend on the machine's locale.
 */
export const buildCosmosChains = (): ReadonlyArray<CosmosChain> =>
  supportedChains
    .map(toWalletChain)
    .sort((a, b) => a.pickerName.localeCompare(b.pickerName, "en"));

/**
 * The Keplr description of every supported chain the registry describes
 * fully, by chain id, for wallets that do not ship with the chain.
 */
export const buildKeplrChainInfos = (): Readonly<
  Record<string, KeplrChainInfo>
> =>
  Object.fromEntries(
    supportedChains.flatMap((chain) => {
      const chainInfo = toKeplrChainInfo(
        chain,
        nativeAssets(
          chain,
          assetLists.find(
            (assetList) => assetList.chainName === chain.chainName
          )
        )
      );
      return chainInfo ? [[chain.chainId, chainInfo]] : [];
    })
  );
