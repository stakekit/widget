/**
 * The page's WalletConnect EVM provider (issue 34): Widget Instances mounted
 * one after another share one provider for the same configuration, instead
 * of each starting a SignClient that the page keeps forever.
 */
import { describe, expect, it } from "@effect/vitest";
import { createConfig, http } from "@wagmi/core";
import { Effect } from "effect";
import type { Chain } from "viem";
import { mainnet, polygon } from "viem/chains";

import { releaseWalletSdks } from "../../src/app/wallet-sdk-release.ts";
import { createEvmWallets } from "../../src/services/wallet/internal/adapters/evm/wallets.ts";
import {
  type EvmProviderOptions,
  pageEvmProviders,
} from "../../src/services/wallet/internal/platform/wallet-connect-page-clients.ts";
import { connectorsForWallets } from "../../src/services/wallet/wallet-descriptors.ts";
import { runWalletEffect } from "../support/run-wallet-effect.ts";
import {
  type FakeEvmProvider,
  makeFakeEvmProvider,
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

/**
 * One Widget Instance's EVM wallets on `chains`, as the wallet runtime
 * builds them; wagmi sets each connector up at once.
 */
const mountWallets = (
  evmProvider: ReturnType<typeof pageProviders>["evmProvider"],
  chains: readonly [Chain, ...Array<Chain>]
) => {
  const wallets = createEvmWallets({
    walletConnectPresentation: {
      connect: ({ connection }) => connection.effect,
    },
    runWalletEffect,
    walletConnectProvider: evmProvider,
  });
  return createConfig({
    chains,
    connectors: connectorsForWallets(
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
    ),
    multiInjectedProviderDiscovery: false,
    storage: null,
    transports: Object.fromEntries(chains.map((chain) => [chain.id, http()])),
  });
};

const providerOf = (config: ReturnType<typeof mountWallets>) =>
  Effect.promise(() => config.connectors[1]!.getProvider());

describe("the page's WalletConnect EVM provider", () => {
  it.effect("is shared by instances mounted one after another", () =>
    Effect.gen(function* () {
      const { inits, evmProvider } = pageProviders();

      const first = mountWallets(evmProvider, [mainnet, polygon]);
      const provider = yield* providerOf(first);
      yield* releaseWalletSdks(first);
      // The same chains in another order are the same configuration.
      const second = mountWallets(evmProvider, [polygon, mainnet]);

      expect(yield* providerOf(second)).toBe(provider);
      expect(inits).toHaveLength(1);
    })
  );

  it.effect("is another one for a different chain set", () =>
    Effect.gen(function* () {
      const { inits, evmProvider } = pageProviders();

      const first = mountWallets(evmProvider, [mainnet]);
      const provider = yield* providerOf(first);
      yield* releaseWalletSdks(first);
      const second = mountWallets(evmProvider, [mainnet, polygon]);

      expect(yield* providerOf(second)).not.toBe(provider);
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

      const first = mountWallets(evmProvider, [mainnet]);
      const failed = yield* Effect.flip(
        Effect.tryPromise(() => first.connectors[1]!.getProvider())
      );
      yield* releaseWalletSdks(first);
      const second = mountWallets(evmProvider, [mainnet]);

      expect(failed.cause).toEqual(new Error("relay unreachable"));
      expect(yield* providerOf(second)).toBe(provider);
      expect(inits).toHaveLength(2);
    })
  );
});
