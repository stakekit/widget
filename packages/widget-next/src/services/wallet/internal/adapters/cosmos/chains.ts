import type { WalletCosmosNetwork } from "../../../../../domain/wallet/network.ts";
import type { Chain } from "../../../wallet-descriptors.ts";

/** A Cosmos chain the wallets connect on, generated from the chain registry by `pnpm gen:cosmos-chains`. */
export type CosmosChain = Readonly<{
  chainId: string;
  /** The registry's name for the chain, e.g. `cosmoshub`. */
  chainName: string;
  /** The name the wallet picker shows. */
  pickerName: string;
  logoUrl?: string;
  rpcUrls: ReadonlyArray<string>;
}>;

export type CosmosChainEntry<Key extends WalletCosmosNetwork> = {
  type: "cosmos";
  network: Key;
  wagmiChain: Chain;
  chain: CosmosChain;
};

export type CosmosChainsMap = {
  [Key in WalletCosmosNetwork]: CosmosChainEntry<Key>;
};
