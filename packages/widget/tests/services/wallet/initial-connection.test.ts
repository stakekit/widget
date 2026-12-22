/**
 * What the wallets do as the Widget starts, over real wagmi and its `injected`
 * connector: only the extensions behind it are fakes.
 */
import { describe, expect, it } from "@effect/vitest";
import {
  type Config,
  createConfig,
  createStorage,
  http,
  injected,
} from "@wagmi/core";
import { getConnection } from "@wagmi/core/actions";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { mainnet, optimism } from "viem/chains";
import { afterAll, beforeAll, vi } from "vitest";

import {
  WagmiOperations,
  wagmiOperations,
} from "../../../src/services/wallet/internal/platform/wagmi-operations.ts";
import { makeInitializeWallet } from "../../../src/services/wallet/internal/runtime/initial-connection.ts";
import {
  type FakeExtension,
  makeFakeExtension,
} from "../../support/fake-extension.ts";

const firstAddress = "0x0000000000000000000000000000000000000001";
const secondAddress = "0x0000000000000000000000000000000000000002";

// wagmi's `injected` finds no provider without a window.
beforeAll(() => {
  vi.stubGlobal("window", globalThis);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** The page's localStorage, which outlives a config as a reload's does. */
const makePage = () => {
  const entries = new Map<string, string>();
  return {
    entries,
    storage: createStorage({
      storage: {
        getItem: (key) => entries.get(key) ?? null,
        removeItem: (key) => void entries.delete(key),
        setItem: (key, value) => void entries.set(key, value),
      },
    }),
  };
};

/** One page load's config, over the extensions by connector id, in order. */
const load = (
  extensions: Readonly<Record<string, FakeExtension>>,
  { storage } = makePage()
) =>
  createConfig({
    chains: [mainnet, optimism],
    connectors: Object.entries(extensions).map(([id, { provider }]) =>
      injected({ target: { id, name: id, provider } })
    ),
    multiInjectedProviderDiscovery: false,
    storage,
    transports: { [mainnet.id]: http(), [optimism.id]: http() },
  });

const initialize = (
  config: Config,
  options: { readonly initialChainId?: number } = {}
) =>
  makeInitializeWallet.pipe(
    Effect.flatMap((run) =>
      run({
        hasExternalProvider: false,
        isLedgerDappBrowser: false,
        isMobileWallet: false,
        queryParamsInitChainId: options.initialChainId,
        wagmiConfig: config,
      })
    ),
    Effect.provideService(WagmiOperations, wagmiOperations)
  );

const connector = (config: Config, id: string) => {
  const found = config.connectors.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No connector ${id}`);
  return found;
};

/** Lets the promises an extension's answer leads to run, in real time. */
const settle = Effect.promise(async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, 20);
  await promise;
});

/**
 * A start past the time of the wallet used last, which stays silent. The user
 * disconnected the other wallet on an earlier visit.
 */
const startPastSilentWallet = Effect.gen(function* () {
  const silent = makeFakeExtension({ accounts: [firstAddress] });
  const other = makeFakeExtension({ accounts: [secondAddress] });
  const answer = silent.silence("eth_accounts");
  const page = makePage();
  page.entries.set("wagmi.recentConnectorId", '"silent"');
  page.entries.set("wagmi.other.disconnected", "true");
  const config = load({ silent, other }, page);
  const starting = yield* initialize(config).pipe(
    Effect.forkChild({ startImmediately: true })
  );
  yield* settle;
  yield* TestClock.adjust("5 seconds");
  yield* Fiber.join(starting);
  return { answer, config, silent };
});

describe("Restoring a wallet", () => {
  it.effect.each([
    { order: "before", ids: ["silent", "healthy"] },
    { order: "after", ids: ["healthy", "silent"] },
  ])(
    "connects a healthy wallet at once with a silent one $order it",
    ({ ids }) =>
      Effect.gen(function* () {
        const extensions = {
          healthy: makeFakeExtension({ accounts: [secondAddress] }),
          silent: makeFakeExtension({ accounts: [firstAddress] }),
        };
        extensions.silent.silence("eth_accounts");
        const config = load(
          Object.fromEntries(
            ids.map((id) => [id, extensions[id as keyof typeof extensions]])
          )
        );

        // The test clock stands still: nothing waits for the silent wallet.
        yield* initialize(config);

        expect(getConnection(config)).toMatchObject({
          address: secondAddress,
          connector: { id: "healthy" },
          status: "connected",
        });
      }).pipe(Effect.scoped)
  );

  it.effect("gives a silent wallet five seconds, then connects it late", () =>
    Effect.gen(function* () {
      const { answer, config, silent } = yield* startPastSilentWallet;
      expect(getConnection(config).status).toBe("disconnected");

      answer();
      yield* settle;

      expect(getConnection(config)).toMatchObject({
        address: firstAddress,
        status: "connected",
      });
      expect(silent.requests).not.toContain("eth_requestAccounts");
    }).pipe(Effect.scoped)
  );

  it.effect("drops a late answer once the user connected another wallet", () =>
    Effect.gen(function* () {
      const { answer, config, silent } = yield* startPastSilentWallet;
      yield* wagmiOperations.connect(config, {
        connector: connector(config, "other"),
      });
      const asked = silent.requests.length;

      answer();
      yield* settle;

      expect(silent.requests).toHaveLength(asked);
      expect(getConnection(config).address).toBe(secondAddress);
    }).pipe(Effect.scoped)
  );

  it.effect("drops a late answer once the user disconnected", () =>
    Effect.gen(function* () {
      const { answer, config } = yield* startPastSilentWallet;
      yield* wagmiOperations.disconnect(config);

      answer();
      yield* settle;

      expect(getConnection(config).status).toBe("disconnected");
    }).pipe(Effect.scoped)
  );

  it.effect(
    "asks only the wallet used last, though another one is approved",
    () =>
      Effect.gen(function* () {
        const approved = makeFakeExtension({ accounts: [firstAddress] });
        const last = makeFakeExtension({ accounts: [secondAddress] });
        const page = makePage();
        page.entries.set("wagmi.recentConnectorId", '"last"');

        const config = load({ approved, last }, page);
        yield* initialize(config);
        expect(getConnection(config).address).toBe(secondAddress);
        expect(config.state.connections.size).toBe(1);

        // The wallet used last is locked: the other one does not take its place.
        const locked = makeFakeExtension({ accounts: [] });
        const reloaded = load({ approved, last: locked }, page);
        yield* initialize(reloaded);
        expect(getConnection(reloaded).status).toBe("disconnected");
        expect(approved.requests).not.toContain("eth_accounts");
      }).pipe(Effect.scoped)
  );

  it.effect("keeps to the wallet it restored first on the next start", () =>
    Effect.gen(function* () {
      const first = makeFakeExtension({ accounts: [firstAddress] });
      const second = makeFakeExtension({ accounts: [secondAddress] });
      const page = makePage();

      const answer = first.silence("eth_accounts");
      yield* initialize(load({ first, second }, page));
      answer();

      const reloaded = load({ first, second }, page);
      yield* initialize(reloaded);
      expect(getConnection(reloaded).address).toBe(secondAddress);
    }).pipe(Effect.scoped)
  );

  it.effect(
    "tries the wallets it offers when it no longer offers the last",
    () =>
      Effect.gen(function* () {
        const offered = makeFakeExtension({ accounts: [firstAddress] });
        const page = makePage();
        page.entries.set("wagmi.recentConnectorId", '"uninstalled"');

        const config = load({ offered }, page);
        yield* initialize(config);
        expect(getConnection(config).address).toBe(firstAddress);
      }).pipe(Effect.scoped)
  );
});

describe("Connecting another wallet", () => {
  it.effect("replaces the connected one", () =>
    Effect.gen(function* () {
      const first = makeFakeExtension({ accounts: [firstAddress] });
      const second = makeFakeExtension({ accounts: [secondAddress] });
      const config = load({ first, second });
      yield* wagmiOperations.connect(config, {
        connector: connector(config, "first"),
      });

      yield* wagmiOperations.connect(config, {
        connector: connector(config, "second"),
      });
      expect([...config.state.connections.values()]).toMatchObject([
        { accounts: [secondAddress] },
      ]);

      // Nothing takes the wallet's place when it ends the connection.
      second.emit("disconnect", new Error("Locked"));
      yield* settle;
      expect(getConnection(config).status).toBe("disconnected");
    })
  );
});
