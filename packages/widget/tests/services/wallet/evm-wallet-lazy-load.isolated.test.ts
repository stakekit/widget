/**
 * Which EVM wallet SDKs a start loads: WalletConnect's and Coinbase's weigh
 * hundreds of kilobytes, and only a wallet connected through them needs them.
 */
import { describe, expect, it } from "@effect/vitest";
import {
  createConfig,
  type CreateConnectorFn,
  http,
  injected,
} from "@wagmi/core";
import { getConnection } from "@wagmi/core/actions";
import { Effect } from "effect";
import { mainnet } from "viem/chains";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";

import { getConfig } from "../../../src/services/wallet/internal/adapters/evm/config.ts";
import { wagmiOperations } from "../../../src/services/wallet/internal/platform/wagmi-operations.ts";
import { connectorsForWallets } from "../../../src/services/wallet/wallet-descriptors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { makeFakeExtension, makePage } from "../../support/fake-extension.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";
import { makeFakeEvmProvider } from "../../support/wallet-connect-evm-provider.ts";
import { StillPageObserver } from "../../support/wallet-sdk-fakes.ts";

const account = "0x0000000000000000000000000000000000000001";

const loads = vi.hoisted(() => ({ coinbase: 0, walletConnect: 0 }));

// wagmi's Coinbase connector loads the SDK as its provider is first read.
vi.mock("@wagmi/connectors", async (original) => ({
  ...(await original<object>()),
  coinbaseWallet: (): CreateConnectorFn => {
    const { provider } = makeFakeExtension({ accounts: [account] });
    return (config) => ({
      ...injected({
        target: {
          id: "coinbaseWalletSDK",
          name: "Coinbase Wallet",
          provider: () => {
            loads.coinbase += 1;
            return provider;
          },
        },
      })(config),
      setup: async () => {},
    });
  },
}));

beforeAll(() => {
  vi.stubGlobal("window", { location: { origin: "https://host.test" } });
  vi.stubGlobal("document", { body: {} });
  vi.stubGlobal("MutationObserver", StillPageObserver);
});
afterAll(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => {
  loads.coinbase = 0;
  loads.walletConnect = 0;
});

/** A page load with the default EVM wallets and what `page` stored. */
const startOn = (page = makePage()) =>
  Effect.gen(function* () {
    const session = makeFakeEvmProvider({ accounts: [account] });
    yield* Effect.promise(() =>
      session.connect({ optionalChains: [mainnet.id] })
    );
    const { connector } = yield* getConfig({
      enabledNetworks: new Set(["ethereum"]),
      institutionalWallets: false,
      runWalletEffect,
      walletCatalogue: "default",
      walletConnectPresentation: {
        connect: ({ connection }) => connection.effect,
      },
      walletConnectProvider: async () => {
        loads.walletConnect += 1;
        return session;
      },
      walletModal: yield* WalletModal,
    });
    if (!connector) return yield* Effect.die("No EVM wallets");
    const config = createConfig({
      chains: [mainnet],
      connectors: connectorsForWallets([connector], {
        appName: "Yield",
        projectId: "project-id",
      }),
      multiInjectedProviderDiscovery: false,
      storage: page.storage,
      transports: { [mainnet.id]: http() },
    });
    yield* wagmiOperations.restore(config, Effect.void);
    return config;
  }).pipe(Effect.provide(WalletModal.layer));

describe("The EVM wallet SDKs a start loads", () => {
  it.effect("are none without a wallet to restore", () =>
    Effect.gen(function* () {
      const config = yield* startOn();

      expect(getConnection(config).status).toBe("disconnected");
      expect(loads).toEqual({ coinbase: 0, walletConnect: 0 });

      // The picker loads one when the user chooses its wallet.
      const coinbase = config.connectors.find(
        ({ id }) => id === "coinbaseWalletSDK"
      );
      if (!coinbase) return yield* Effect.die("No Coinbase Wallet");
      yield* wagmiOperations.connect(config, { connector: coinbase });
      expect(loads.coinbase).toBeGreaterThan(0);
      expect(loads.walletConnect).toBe(0);
    }).pipe(Effect.scoped)
  );

  it.effect("are WalletConnect's to restore its session", () =>
    Effect.gen(function* () {
      const page = makePage();
      page.entries.set("wagmi.walletConnect.requestedChains", "[1]");

      const config = yield* startOn(page);

      expect(getConnection(config)).toMatchObject({
        address: account,
        status: "connected",
      });
      expect(loads.coinbase).toBe(0);
      expect(loads.walletConnect).toBeGreaterThan(0);
    }).pipe(Effect.scoped)
  );

  it.effect("are Coinbase's when it was the wallet used last", () =>
    Effect.gen(function* () {
      const page = makePage();
      page.entries.set("wagmi.recentConnectorId", '"coinbaseWalletSDK"');

      const config = yield* startOn(page);

      expect(getConnection(config)).toMatchObject({
        connector: { id: "coinbaseWalletSDK" },
        status: "connected",
      });
      expect(loads.walletConnect).toBe(0);
    }).pipe(Effect.scoped)
  );

  it.effect("never ask for a new session in place of an outdated one", () =>
    Effect.gen(function* () {
      const page = makePage();
      // The project enabled Ethereum after the wallet approved Optimism.
      page.entries.set("wagmi.walletConnect.requestedChains", "[10]");

      const config = yield* startOn(page);

      expect(getConnection(config).status).toBe("disconnected");
    }).pipe(Effect.scoped)
  );
});
