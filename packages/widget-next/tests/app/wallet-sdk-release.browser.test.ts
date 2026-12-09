/**
 * `releaseWalletSdks` (issue 34): what a closed Widget Instance's wallets
 * leave on page-wide SDK state is let go. Chromium only: whether wagmi
 * still holds the connectors is seen through a forced garbage collection.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { mainnet } from "viem/chains";
import { cdp } from "vitest/browser";
import { type CreateConnectorFn, createConfig, http } from "wagmi";
import { getConnectors } from "wagmi/actions";
import { mock } from "wagmi/connectors";

import { releaseWalletSdks } from "../../src/app/wallet-sdk-release.ts";

const account = "0x1111111111111111111111111111111111111111";

/**
 * A provider with its own emitter, as WalletConnect's EthereumProvider is:
 * the events it has listeners for.
 */
const emitterProvider = () => {
  const listened = new Set<string>();
  return {
    listened,
    events: {
      on: (event: string) => listened.add(event),
      removeAllListeners: () => listened.clear(),
    },
  };
};

/** wagmi's mock connector with `type` and the provider `getProvider` gives. */
const connectorOf =
  (type: string, getProvider: () => Promise<unknown>): CreateConnectorFn =>
  (config) => ({
    ...mock({ accounts: [account] })(config),
    id: `${type}-connector`,
    type,
    getProvider,
  });

const configOf = (connectors: Array<CreateConnectorFn>) =>
  createConfig({
    chains: [mainnet],
    connectors,
    transports: { [mainnet.id]: http() },
    storage: null,
    multiInjectedProviderDiscovery: false,
  });

/**
 * Collects twice, each in its own task: a `WeakRef` keeps its target alive
 * until the task that created or read it ends.
 */
const collectGarbage = async () => {
  for (let pass = 0; pass < 2; pass += 1) {
    const { promise, resolve } = Promise.withResolvers<void>();
    // A macrotask, so the task that read the `WeakRef` has ended.
    setTimeout(resolve, 0);
    await promise;
    await cdp().send("HeapProfiler.collectGarbage");
  }
};

describe("releaseWalletSdks", () => {
  it.effect(
    "drops every listener of each WalletConnect provider and only theirs",
    () =>
      Effect.gen(function* () {
        const walletConnect = emitterProvider();
        const injected = emitterProvider();
        for (const provider of [walletConnect, injected]) {
          provider.events.on("connect");
          provider.events.on("session_delete");
        }
        const config = configOf([
          connectorOf("walletConnect", async () => walletConnect),
          connectorOf("injected", async () => injected),
          // A provider that never started is nothing to release.
          connectorOf("walletConnect", () =>
            Promise.reject(new Error("offline"))
          ),
        ]);

        yield* releaseWalletSdks(config);

        expect([...walletConnect.listened]).toEqual([]);
        expect([...injected.listened]).toEqual(["connect", "session_delete"]);
      })
  );

  // Live: the collection waits for real macrotasks.
  it.live("lets wagmi drop the connectors it returned last", () =>
    Effect.gen(function* () {
      // A closed instance's config, read through `getConnectors` as the
      // wallet services read it; the test keeps only a weak reference.
      const connector = yield* Effect.suspend(() => {
        const config = configOf([
          connectorOf("injected", async () => emitterProvider()),
        ]);
        const returned = new WeakRef(getConnectors(config)[0]!);
        return releaseWalletSdks(config).pipe(Effect.as(returned));
      });

      yield* Effect.promise(collectGarbage);

      expect(connector.deref()).toBeUndefined();
    })
  );
});
