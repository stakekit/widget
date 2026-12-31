import { Schema } from "effect";
import { mainnet } from "viem/chains";

import { Network } from "../../../../../../domain/network/network.ts";
import type { Chain } from "../../../../wallet-descriptors.ts";
import { getWalletNetworkLogo } from "../../../runtime/assets.ts";
import { toWagmiChainId } from "../../../wagmi-seam.ts";
import type { CosmosChain } from "../chains.ts";

const isNetwork = Schema.is(Network);

const getChainIconUrl = (chain: CosmosChain) => {
  if (chain.chainId === "osmosis-1") {
    return getWalletNetworkLogo("osmosis");
  }
  if (chain.logoUrl !== undefined) return chain.logoUrl;
  return isNetwork(chain.chainName)
    ? getWalletNetworkLogo(chain.chainName)
    : undefined;
};

export const getWagmiChain = (chain: CosmosChain): Chain => {
  const iconUrl = getChainIconUrl(chain);
  const rpcUrls = chain.rpcUrls.length ? [...chain.rpcUrls] : [""];
  return {
    id: toWagmiChainId(chain.chainId),
    ...(iconUrl === undefined ? {} : { iconUrl }),

    name: chain.pickerName,
    // wagmi's Chain requires a native currency, but nothing reads it for a
    // Cosmos chain: no viem client runs on one, and its tokens, balances and
    // fees come from the Yield API and the Keplr chain description
    // (`generated/keplr-chain-infos.ts`). Filling it from that description
    // would load it, a lazy chunk, with the wallet topology.
    nativeCurrency: mainnet.nativeCurrency,
    rpcUrls: {
      default: { http: rpcUrls },
      public: { http: rpcUrls },
    },
  };
};
