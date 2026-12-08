import {
  getProtocolChainIdentity,
  type WalletCosmosNetwork,
  walletCosmosNetworks,
} from "../../../../../../domain/wallet/network";
import { cosmosChains } from "../../../../../../generated/cosmos-chains";
import type { CosmosChain } from "../chains";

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
