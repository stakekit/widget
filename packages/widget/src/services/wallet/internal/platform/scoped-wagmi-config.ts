import { createConfig, type CreateConfigParameters, http } from "@wagmi/core";
import { getConnectors } from "@wagmi/core/actions";
import { Effect, Predicate } from "effect";
import { createClient } from "viem";

import type { Chain } from "../../wallet-descriptors.ts";
import { WalletIntegrationError } from "../../wallet-errors.ts";

export const omitEnsUniversalResolver = (chain: Chain): Chain => {
  if (!chain.contracts?.ensUniversalResolver) return chain;

  const { ensUniversalResolver: _ensUniversalResolver, ...contracts } =
    chain.contracts;

  return { ...chain, contracts };
};

/**
 * Creating the config starts connector setup. Own it immediately, even if
 * discovery or observation fails before the Wallet Runtime is available.
 */
export const acquireWagmiConfig = ({
  chains,
  connectors,
  storage,
}: Pick<CreateConfigParameters, "chains" | "connectors" | "storage">) =>
  Effect.acquireRelease(
    Effect.try({
      try: () =>
        createConfig({
          chains,
          client: ({ chain }) => createClient({ chain, transport: http() }),
          connectors,
          multiInjectedProviderDiscovery: false,
          storage,
        }),
      catch: (cause) =>
        new WalletIntegrationError({
          cause,
          message: "Could not create wallet configuration",
          operation: "create-config",
        }),
    }),
    (config) =>
      Effect.sync(() => {
        // The page's WalletConnect provider outlives every instance. Release
        // only our listeners, never its sessions or another instance's listeners.
        for (const connector of config.connectors) {
          if (
            Predicate.hasProperty(connector, "releaseListeners") &&
            Predicate.isFunction(connector.releaseListeners)
          ) {
            connector.releaseListeners();
          }
        }
        // Wagmi retains the connectors getConnectors returned last (issue 34).
        getConnectors({ ...config, connectors: [] });
      })
  );
