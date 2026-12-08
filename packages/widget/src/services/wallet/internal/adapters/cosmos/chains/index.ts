import { Schema } from "effect";
import { mainnet } from "viem/chains";

import { Network } from "../../../../../../domain/network/network";
import type { Chain } from "../../../../wallet-descriptors";
import { getWalletNetworkLogo } from "../../../runtime/assets";
import { toWagmiChainId } from "../../../wagmi-seam";
import type { CosmosChain } from "../chains";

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
    // TODO: change this
    nativeCurrency: mainnet.nativeCurrency,
    rpcUrls: {
      default: { http: rpcUrls },
      public: { http: rpcUrls },
    },
  };
};
