import { Effect, Layer, Predicate } from "effect";
import type { Config } from "wagmi";
import { getConnectors } from "wagmi/actions";

import { WalletService } from "#legacy/services/wallet/wallet-service.ts";

/** A provider with its own event emitter, as WalletConnect's is. */
const hasEvents = (
  provider: unknown
): provider is { readonly events: { removeAllListeners: () => unknown } } =>
  Predicate.hasProperty(provider, "events") &&
  Predicate.hasProperty(provider.events, "removeAllListeners") &&
  Predicate.isFunction(provider.events.removeAllListeners);

/**
 * Lets go of what page-wide wallet SDK state holds of a closed Widget
 * Instance's wallets (`config`), which would otherwise keep the instance,
 * its DOM and the removed element alive (issue 34, `PERF.md`):
 *
 * - Each instance's WalletConnect connector starts its own provider on
 *   WalletConnect's core, which the SDK shares across the page and never
 *   releases. The provider's listeners are wagmi's, bound to the connector,
 *   whose `connect` runs effects in the instance's runtime: dropping them
 *   leaves the core holding only the SDK's own objects.
 * - wagmi's `getConnectors` keeps the connectors it last returned in module
 *   state; asking it for none replaces them.
 */
export const releaseWalletSdks = (config: Config): Effect.Effect<void> =>
  Effect.promise(async () => {
    await Promise.all(
      config.connectors
        .filter((connector) => connector.type === "walletConnect")
        .map(async (connector) => {
          const provider = await connector.getProvider().catch(() => undefined);
          if (hasEvents(provider)) provider.events.removeAllListeners();
        })
    );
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
