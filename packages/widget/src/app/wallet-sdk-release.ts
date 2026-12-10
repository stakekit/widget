import type { Config } from "@wagmi/core";
import { getConnectors } from "@wagmi/core/actions";
import { Effect, Layer } from "effect";

import { releaseConnectorListeners } from "../services/wallet/wallet-descriptors.ts";
import { WalletService } from "../services/wallet/wallet-service.ts";

/**
 * Lets go of what page-wide wallet SDK state holds of a closed Widget
 * Instance's wallets (`config`), which would otherwise keep the instance,
 * its DOM and the removed element alive (issue 34, `PERF.md`):
 *
 * - The page's WalletConnect provider (`walletConnectPageClients`) outlives
 *   every instance. Each instance's connectors listen on it, bound to
 *   connectors whose `connect` runs effects in the instance's runtime: only
 *   those listeners are dropped, so the instance mounted next keeps its own.
 *   No session is disconnected.
 * - wagmi's `getConnectors` keeps the connectors it last returned in module
 *   state; asking it for none replaces them.
 */
export const releaseWalletSdks = (config: Config): Effect.Effect<void> =>
  Effect.sync(() => {
    for (const connector of config.connectors)
      releaseConnectorListeners(connector);
    getConnectors({ ...config, connectors: [] });
  });

/** Releases the wallet SDKs' hold on the Widget Instance when it closes. */
export const walletSdkReleaseLayer: Layer.Layer<never, never, WalletService> =
  Layer.effectDiscard(
    Effect.gen(function* () {
      const wallet = yield* WalletService;
      yield* Effect.addFinalizer(() => releaseWalletSdks(wallet.wagmiConfig));
    })
  );
