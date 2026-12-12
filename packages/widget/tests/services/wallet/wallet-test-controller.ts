import { createConfig, http } from "@wagmi/core";
import { createClient } from "viem";
import { mainnet } from "viem/chains";

import { omitEnsUniversalResolver } from "../../../src/services/wallet/internal/platform/scoped-wagmi-config.ts";
import type { WalletController } from "../../../src/services/wallet/internal/runtime/wagmi-config.ts";

/** A fresh config for tests that supply their own Wallet Controller. */
export const makeDefaultConfig = () =>
  createConfig({
    chains: [omitEnsUniversalResolver(mainnet)],
    client: ({ chain }) => createClient({ chain, transport: http() }),
    multiInjectedProviderDiscovery: false,
    storage: null,
  });

export const makeWalletTestController = (
  controller: Record<string, unknown>
): WalletController =>
  ({
    cosmosConfig: { cosmosChainsMap: {} },
    evmConfig: { evmChains: [], evmChainsMap: {} },
    isLedgerLive: false,
    miscConfig: { miscChainsMap: {} },
    substrateConfig: { substrateChainsMap: {} },
    ...controller,
  }) as unknown as WalletController;
