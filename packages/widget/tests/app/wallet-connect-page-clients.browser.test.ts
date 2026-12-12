/**
 * The page's WalletConnect EVM provider (issue 34): Widget Instances mounted
 * one after another share one provider for the same configuration, instead
 * of each starting a SignClient that the page keeps forever.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { mainnet, polygon } from "viem/chains";

import {
  type EvmProviderOptions,
  pageEvmProviders,
} from "../../src/services/wallet/internal/platform/wallet-connect-page-clients.ts";
import {
  type FakeEvmProvider,
  makeFakeEvmProvider,
  mountEvmWallets,
} from "../support/wallet-connect-evm-provider.ts";

const account = "0x0000000000000000000000000000000000000001";

/** The page's providers, counting the inits. */
const pageProviders = (
  init: (options: EvmProviderOptions) => Promise<FakeEvmProvider> = async () =>
    makeFakeEvmProvider({ accounts: [account] })
) => {
  const inits: Array<EvmProviderOptions> = [];
  const evmProvider = pageEvmProviders((options) => {
    inits.push(options);
    return init(options);
  });
  return { inits, evmProvider };
};

/** Resolve the provider, then close this instance before mounting the next. */
const providerOf = (...args: Parameters<typeof mountEvmWallets>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const config = yield* mountEvmWallets(...args);
      return yield* Effect.tryPromise(() =>
        config.connectors[1]!.getProvider()
      );
    })
  );

describe("the page's WalletConnect EVM provider", () => {
  it.effect("is shared by instances mounted one after another", () =>
    Effect.gen(function* () {
      const { inits, evmProvider } = pageProviders();

      const provider = yield* providerOf(evmProvider, [mainnet, polygon]);
      // The same chains in another order are the same configuration.
      expect(yield* providerOf(evmProvider, [polygon, mainnet])).toBe(provider);
      expect(inits).toHaveLength(1);
    })
  );

  it.effect("is another one for a different chain set", () =>
    Effect.gen(function* () {
      const { inits, evmProvider } = pageProviders();

      const provider = yield* providerOf(evmProvider, [mainnet]);
      expect(yield* providerOf(evmProvider, [mainnet, polygon])).not.toBe(
        provider
      );
      expect(inits.map(({ chains }) => chains)).toEqual([
        [mainnet.id],
        [mainnet.id, polygon.id],
      ]);
    })
  );

  it.effect("is initialized again by the next instance after a failure", () =>
    Effect.gen(function* () {
      const provider = makeFakeEvmProvider({ accounts: [account] });
      const { inits, evmProvider } = pageProviders(async () => {
        if (inits.length === 1) throw new Error("relay unreachable");
        return provider;
      });

      const failed = yield* Effect.flip(providerOf(evmProvider, [mainnet]));

      expect(failed.cause).toEqual(new Error("relay unreachable"));
      expect(yield* providerOf(evmProvider, [mainnet])).toBe(provider);
      expect(inits).toHaveLength(2);
    })
  );
});
