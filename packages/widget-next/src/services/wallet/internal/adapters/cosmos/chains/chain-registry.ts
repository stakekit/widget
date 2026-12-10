import {
  getProtocolChainIdentity,
  type WalletCosmosNetwork,
  walletCosmosNetworks,
} from "../../../../../../domain/wallet/network.ts";
import { cosmosChains } from "../../../../../../generated/cosmos-chains.ts";
import type { CosmosChain } from "../chains.ts";

/** Generated from the chain registry by `pnpm gen:cosmos-chains`. */
export const cosmosRegistryChains: ReadonlyArray<CosmosChain> = cosmosChains;

export const registryIdsToSKCosmosNetworks: Readonly<
  Record<string, WalletCosmosNetwork>
> = Object.fromEntries(
  walletCosmosNetworks.map((network) => [
    getProtocolChainIdentity(network).chainId,
    network,
  ])
);
