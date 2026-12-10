import { createConfig, http } from "@wagmi/core";
import { createClient } from "viem";
import { mainnet } from "viem/chains";

import type { Chain as WalletChain } from "./wallet-descriptors.ts";

export const omitEnsUniversalResolver = (chain: WalletChain): WalletChain => {
  if (!chain.contracts?.ensUniversalResolver) return chain;

  const { ensUniversalResolver: _ensUniversalResolver, ...contracts } =
    chain.contracts;

  return { ...chain, contracts };
};

export const makeDefaultConfig = () =>
  createConfig({
    chains: [omitEnsUniversalResolver(mainnet)],
    client: ({ chain }) =>
      createClient({
        chain,
        transport: http(chain.rpcUrls.default.http.find((url) => !!url)),
      }),
  });
