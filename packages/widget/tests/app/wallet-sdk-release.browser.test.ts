/**
 * `releaseWalletSdks` (issue 34): what a closed Widget Instance's wallets
 * leave on page-wide SDK state is let go. Chromium only: whether wagmi
 * still holds the connectors is seen through a forced garbage collection.
 */
import { describe, expect, it } from "@effect/vitest";
import { mock } from "@wagmi/connectors";
import { type CreateConnectorFn, createConfig, http } from "@wagmi/core";
import { getConnectors } from "@wagmi/core/actions";
import { Effect } from "effect";
import { mainnet } from "viem/chains";
import { vi } from "vitest";
import { cdp } from "vitest/browser";

import { releaseWalletSdks } from "../../src/app/wallet-sdk-release.ts";
import { createEvmWallets } from "../../src/services/wallet/internal/adapters/evm/wallets.ts";
import { connectorsForWallets } from "../../src/services/wallet/wallet-descriptors.ts";
import { runWalletEffect } from "../support/run-wallet-effect.ts";
import {
  type FakeEvmProvider,
  makeFakeEvmProvider,
} from "../support/wallet-connect-evm-provider.ts";

const account = "0x1111111111111111111111111111111111111111";

/** wagmi's mock connector with `type` and the provider `getProvider` gives. */
const connectorOf =
  (type: string, getProvider: () => Promise<unknown>): CreateConnectorFn =>
  (config) => ({
    ...mock({ accounts: [account] })(config),
    id: `${type}-connector`,
    type,
    getProvider,
  });

/** One Widget Instance's EVM WalletConnect wallets over the page's provider. */
const walletsOf = (provider: FakeEvmProvider) => {
  const wallets = createEvmWallets({
    walletConnectPresentation: {
      connect: ({ connection }) => connection.effect,
    },
    runWalletEffect,
    walletConnectProvider: async () => provider,
  });
  return configOf(
    connectorsForWallets(
      [
        {
          groupName: "Ethereum",
          wallets: [
            wallets.metaMaskWallet,
            wallets.walletConnectWallet,
            wallets.ledgerWallet,
          ],
        },
      ],
      { appName: "StakeKit", projectId: "project-id" }
    )
  );
};

/** The listeners an instance's setup added to `provider` beyond `before`. */
const listenersAfterSetup = (
  provider: FakeEvmProvider,
  before: ReadonlyArray<unknown>
) =>
  Effect.promise(() =>
    vi.waitFor(() => {
      const added = provider
        .listeners()
        .filter((listener) => !before.includes(listener));
      // wagmi's setup listens for `connect` and `session_delete`.
      expect(added).toHaveLength(2);
      return added;
    })
  );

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
  it.live("drops only this instance's listeners", () =>
    Effect.gen(function* () {
      // The page's provider, shared by two instances mounted one after
      // the other.
      const provider = makeFakeEvmProvider({ accounts: [account] });
      const first = walletsOf(provider);
      const firstListeners = yield* listenersAfterSetup(provider, []);
      const second = walletsOf(provider);
      const secondListeners = yield* listenersAfterSetup(
        provider,
        firstListeners
      );

      yield* releaseWalletSdks(first);

      expect(provider.listeners()).toEqual(secondListeners);
      expect(secondListeners).not.toEqual([]);
      yield* releaseWalletSdks(second);
      expect(provider.listeners()).toEqual([]);
    })
  );

  // Live: the collection waits for real macrotasks.
  it.live("lets wagmi drop the connectors it returned last", () =>
    Effect.gen(function* () {
      // A closed instance's config, read through `getConnectors` as the
      // wallet services read it; the test keeps only a weak reference.
      const connector = yield* Effect.suspend(() => {
        const config = configOf([connectorOf("injected", async () => ({}))]);
        const returned = new WeakRef(getConnectors(config)[0]!);
        return releaseWalletSdks(config).pipe(Effect.as(returned));
      });

      yield* Effect.promise(collectGarbage);

      expect(connector.deref()).toBeUndefined();
    })
  );
});
