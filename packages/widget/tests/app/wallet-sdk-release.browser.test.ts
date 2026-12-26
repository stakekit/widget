/**
 * Wallet SDK lifetime (issue 34): what a closed Widget Instance's wallets
 * leave on page-wide SDK state is let go. Chromium only: whether wagmi
 * still holds the connectors is seen through a forced garbage collection.
 */
import { describe, expect, it } from "@effect/vitest";
import { mock } from "@wagmi/connectors";
import type { Config } from "@wagmi/core";
import { getConnectors } from "@wagmi/core/actions";
import { Effect, Exit, Scope } from "effect";
import { mainnet } from "viem/chains";
import { cdp } from "vitest/browser";

import { acquireWagmiConfig } from "../../src/services/wallet/internal/platform/scoped-wagmi-config.ts";
import {
  type FakeEvmProvider,
  makeFakeEvmProvider,
  mountEvmWallets,
} from "../support/wallet-connect-evm-provider.ts";

const account = "0x1111111111111111111111111111111111111111";

/** Connects over WalletConnect; the listeners that adds beyond `before`. */
const listenersAfterConnect = (
  config: Config,
  provider: FakeEvmProvider,
  before: ReadonlyArray<unknown>
) =>
  Effect.gen(function* () {
    const walletConnect = config.connectors.find(
      ({ id }) => id === "walletConnect"
    );
    if (!walletConnect) return yield* Effect.die("No WalletConnect wallet");
    yield* Effect.promise(() => walletConnect.connect());
    return provider
      .listeners()
      .filter((listener) => !before.includes(listener));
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

describe("wallet SDK lifetime", () => {
  it.live(
    "drops only this instance's listeners and keeps the page session",
    () =>
      Effect.gen(function* () {
        const provider = makeFakeEvmProvider({ accounts: [account] });
        yield* Effect.promise(() =>
          provider.connect({ optionalChains: [mainnet.id] })
        );
        const evmProvider = async () => provider;
        const owner = yield* Effect.scope;
        const first = yield* Scope.fork(owner);
        const second = yield* Scope.fork(owner);
        const firstListeners = yield* mountEvmWallets(evmProvider, [
          mainnet,
        ]).pipe(
          Scope.provide(first),
          Effect.flatMap((config) =>
            listenersAfterConnect(config, provider, [])
          )
        );
        expect(firstListeners).not.toEqual([]);
        const secondListeners = yield* mountEvmWallets(evmProvider, [
          mainnet,
        ]).pipe(
          Scope.provide(second),
          Effect.flatMap((config) =>
            listenersAfterConnect(config, provider, firstListeners)
          )
        );

        yield* Scope.close(first, Exit.void);
        expect(provider.listeners()).toEqual(secondListeners);
        expect(secondListeners).not.toEqual([]);
        yield* Scope.close(second, Exit.void);
        expect(provider.listeners()).toEqual([]);
        expect(provider.accounts).toEqual([account]);
      })
  );

  // Live: the collection waits for real macrotasks.
  it.live("lets wagmi drop the connectors it returned last", () =>
    Effect.gen(function* () {
      // A closed instance's config, read through `getConnectors` as the
      // wallet services read it; the test keeps only a weak reference.
      const connector = yield* Effect.scoped(
        Effect.gen(function* () {
          const config = yield* acquireWagmiConfig({
            chains: [mainnet],
            connectors: [mock({ accounts: [account] })],
            storage: null,
          });
          return new WeakRef(getConnectors(config)[0]!);
        })
      );

      yield* Effect.promise(collectGarbage);

      expect(connector.deref()).toBeUndefined();
    })
  );
});
