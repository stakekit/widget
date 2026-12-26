/**
 * What the wallets do as the Widget starts, over real wagmi and its `injected`
 * connector: only the extensions behind it are fakes.
 */
import { describe, expect, it } from "@effect/vitest";
import {
  type Config,
  createConfig,
  type CreateConnectorFn,
  createStorage,
  http,
} from "@wagmi/core";
import { getConnection } from "@wagmi/core/actions";
import { Effect, Fiber, Stream } from "effect";
import { TestClock } from "effect/testing";
import { mainnet, optimism } from "viem/chains";
import { afterAll, beforeAll, vi } from "vitest";

import { injectedConnector } from "../../../src/services/wallet/internal/adapters/evm/injected-connector.ts";
import {
  WagmiOperations,
  wagmiOperations,
} from "../../../src/services/wallet/internal/platform/wagmi-operations.ts";
import { makeInitializeWallet } from "../../../src/services/wallet/internal/runtime/initial-connection.ts";
import {
  type FakeExtension,
  makeFakeExtension,
  makePage,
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

/**
 * One page load's config, over the extensions by connector id, in order.
 * `disconnect` stands in for how every wallet takes a disconnect.
 */
const load = (
  extensions: Readonly<Record<string, FakeExtension>>,
  { storage } = makePage(),
  disconnect?: () => Promise<void>
) =>
  createConfig({
    chains: [mainnet, optimism],
    connectors: Object.entries(extensions).map(
      ([id, { provider }]): CreateConnectorFn =>
        (config) => ({
          ...injectedConnector({ target: { id, name: id, provider } })(config),
          ...(disconnect === undefined ? {} : { disconnect }),
        })
    ),
    multiInjectedProviderDiscovery: false,
    storage,
    transports: { [mainnet.id]: http(), [optimism.id]: http() },
  });

/** Runs the start up to the wallet service; returns the prompts that follow. */
const initialize = (
  config: Config,
  options: {
    readonly initialChainId?: number;
    readonly isMobileWallet?: boolean;
  } = {}
) =>
  makeInitializeWallet.pipe(
    Effect.flatMap((run) =>
      run({
        evmChains: config.chains,
        hasExternalProvider: false,
        isLedgerDappBrowser: false,
        isMobileWallet: options.isMobileWallet ?? false,
        lateListing: Effect.void,
        queryParamsInitChainId: options.initialChainId,
        wagmiConfig: config,
      })
    ),
    Effect.provideService(WagmiOperations, wagmiOperations)
  );

/** A whole start: the restore, then what it asks the wallet for. */
const start = (config: Config) => Effect.flatten(initialize(config));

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
const startPastSilentWallet = Effect.fnUntraced(function* (
  options?: Parameters<typeof initialize>[1]
) {
  const silent = makeFakeExtension({ accounts: [firstAddress] });
  const other = makeFakeExtension({ accounts: [secondAddress] });
  const answer = silent.silence("eth_accounts");
  const page = makePage();
  page.entries.set("wagmi.recentConnectorId", '"silent"');
  page.entries.set("wagmi.other.disconnected", "true");
  const config = load({ silent, other }, page);
  const starting = yield* initialize(config, options).pipe(
    Effect.forkChild({ startImmediately: true })
  );
  yield* settle;
  yield* TestClock.adjust("5 seconds");
  const prompts = yield* Fiber.join(starting);
  return { answer, config, prompts, silent };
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
        yield* start(config);

        expect(getConnection(config)).toMatchObject({
          address: secondAddress,
          connector: { id: "healthy" },
          status: "connected",
        });
      }).pipe(Effect.scoped)
  );

  it.effect("gives a silent wallet five seconds, then connects it late", () =>
    Effect.gen(function* () {
      const { answer, config, silent } = yield* startPastSilentWallet();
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

  it.effect("waits five seconds for a silent store and wallet together", () =>
    Effect.gen(function* () {
      const silent = makeFakeExtension({ accounts: [firstAddress] });
      silent.silence("eth_accounts");
      const entries = new Map<string, string>();
      const storage = createStorage({
        storage: {
          getItem: (key) =>
            key === "wagmi.store"
              ? Promise.withResolvers<string | null>().promise
              : (entries.get(key) ?? null),
          removeItem: (key) => void entries.delete(key),
          setItem: (key, value) => void entries.set(key, value),
        },
      });
      const starting = yield* initialize(
        load({ silent }, { entries, storage })
      ).pipe(Effect.forkChild({ startImmediately: true }));
      yield* settle;
      yield* TestClock.adjust("5 seconds");
      yield* settle;

      expect(starting.pollUnsafe()).toBeDefined();
    }).pipe(Effect.scoped)
  );

  it.effect("drops a late answer once the user connected another wallet", () =>
    Effect.gen(function* () {
      const { answer, config, silent } = yield* startPastSilentWallet();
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
      const { answer, config } = yield* startPastSilentWallet();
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
        yield* start(config);
        expect(getConnection(config).address).toBe(secondAddress);
        expect(config.state.connections.size).toBe(1);

        // The wallet used last is locked: the other one does not take its place.
        const locked = makeFakeExtension({ accounts: [] });
        const reloaded = load({ approved, last: locked }, page);
        yield* start(reloaded);
        expect(getConnection(reloaded).status).toBe("disconnected");
        expect(approved.requests).not.toContain("eth_accounts");
      }).pipe(Effect.scoped)
  );

  it.effect.each([
    {
      outcome: "fails",
      connect: async () => {
        throw new Error("Wallet unavailable");
      },
    },
    {
      outcome: "shares no account",
      connect: async () => ({ accounts: [], chainId: mainnet.id }),
    },
  ])(
    "connects an extension by its second name when the first $outcome",
    ({ connect }) =>
      Effect.gen(function* () {
        const extension = makeFakeExtension({ accounts: [firstAddress] });
        const config = load({ named: extension, announced: extension });
        Object.assign(connector(config, "named"), { connect });

        yield* start(config);

        expect(getConnection(config)).toMatchObject({
          address: firstAddress,
          connector: { id: "announced" },
        });
      }).pipe(Effect.scoped)
  );

  it.effect("connects an extension with two names once", () =>
    Effect.gen(function* () {
      const extension = makeFakeExtension({ accounts: [firstAddress] });
      const config = load({ named: extension, announced: extension });

      yield* start(config);
      yield* settle;

      expect(getConnection(config).address).toBe(firstAddress);
      // Only a connect asks for the chain.
      expect(
        extension.requests.filter((method) => method === "eth_chainId")
      ).toHaveLength(1);
    }).pipe(Effect.scoped)
  );

  it.effect("keeps to the wallet it restored first on the next start", () =>
    Effect.gen(function* () {
      const first = makeFakeExtension({ accounts: [firstAddress] });
      const second = makeFakeExtension({ accounts: [secondAddress] });
      const page = makePage();

      const answer = first.silence("eth_accounts");
      yield* start(load({ first, second }, page));
      answer();

      const reloaded = load({ first, second }, page);
      yield* start(reloaded);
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
        yield* start(config);
        expect(getConnection(config).address).toBe(firstAddress);
      }).pipe(Effect.scoped)
  );
});

describe("The prompts a start leads to", () => {
  it.effect("follow the start: a network switch nobody answers", () =>
    Effect.gen(function* () {
      const wallet = makeFakeExtension({ accounts: [firstAddress] });
      const answer = wallet.silence("wallet_switchEthereumChain");
      const config = load({ wallet });

      const prompts = yield* initialize(config, {
        initialChainId: optimism.id,
      });
      expect(wallet.requests).not.toContain("wallet_switchEthereumChain");

      yield* prompts.pipe(Effect.forkScoped({ startImmediately: true }));
      yield* settle;
      expect(wallet.requests).toContain("wallet_switchEthereumChain");
      expect(getConnection(config)).toMatchObject({
        address: firstAddress,
        chainId: mainnet.id,
        status: "connected",
      });

      answer();
      yield* settle;
      expect(getConnection(config).chainId).toBe(optimism.id);
    }).pipe(Effect.scoped)
  );

  it.effect("ask a wallet on a network the widget does not know", () =>
    Effect.gen(function* () {
      const wallet = makeFakeExtension({
        accounts: [firstAddress],
        chainId: 324,
      });
      const config = load({ wallet });

      // The link names the network a disconnected widget starts on.
      const prompts = yield* initialize(config, {
        initialChainId: mainnet.id,
      });
      expect(getConnection(config).chainId).toBe(324);
      yield* prompts;

      expect(getConnection(config).chainId).toBe(mainnet.id);
    }).pipe(Effect.scoped)
  );

  it.effect("leave out a network the wallet does not offer", () =>
    Effect.gen(function* () {
      const wallet = makeFakeExtension({
        accounts: [firstAddress],
        chainId: 324,
      });
      const config = load({ wallet });
      Object.assign(connector(config, "wallet"), {
        $filteredChains: Stream.succeed([optimism]),
      });

      yield* Effect.flatten(initialize(config, { initialChainId: mainnet.id }));

      expect(getConnection(config).chainId).toBe(324);
      expect(wallet.requests).not.toContain("wallet_switchEthereumChain");
    }).pipe(Effect.scoped)
  );

  it.effect("ask a wallet that answered late for the link's network", () =>
    Effect.gen(function* () {
      const { answer, config, prompts } = yield* startPastSilentWallet({
        initialChainId: optimism.id,
      });
      yield* prompts.pipe(Effect.forkScoped({ startImmediately: true }));

      answer();
      yield* settle;

      expect(getConnection(config)).toMatchObject({
        address: firstAddress,
        chainId: optimism.id,
      });
    }).pipe(Effect.scoped)
  );

  it.effect("connect a wallet app's own wallet, without a wait for it", () =>
    Effect.gen(function* () {
      const app = makeFakeExtension({ accounts: [firstAddress] });
      const page = makePage();
      page.entries.set("wagmi.injected.disconnected", "true");
      const answer = app.silence("wallet_requestPermissions");
      const config = load({ injected: app }, page);

      const prompts = yield* initialize(config, { isMobileWallet: true });
      yield* prompts.pipe(Effect.forkScoped({ startImmediately: true }));
      yield* settle;
      expect(app.requests).toContain("wallet_requestPermissions");
      // The pages would wait for a connecting wallet.
      expect(getConnection(config).status).toBe("disconnected");

      answer();
      yield* settle;
      expect(getConnection(config)).toMatchObject({
        address: firstAddress,
        status: "connected",
      });
    }).pipe(Effect.scoped)
  );

  /** Starts in a wallet app whose wallet and the one used last are silent. */
  const startInWalletApp = Effect.fnUntraced(function* () {
    const last = makeFakeExtension({ accounts: [secondAddress] });
    const app = makeFakeExtension({ accounts: [firstAddress] });
    const answerLast = last.silence("eth_accounts");
    const answerApp = app.silence("wallet_requestPermissions");
    const page = makePage();
    page.entries.set("wagmi.recentConnectorId", '"last"');
    const config = load({ last, injected: app }, page);
    const starting = yield* initialize(config, {
      initialChainId: optimism.id,
      isMobileWallet: true,
    }).pipe(Effect.forkChild({ startImmediately: true }));
    yield* settle;
    yield* TestClock.adjust("5 seconds");
    const prompts = yield* Fiber.join(starting);
    const prompting = yield* prompts.pipe(
      Effect.forkScoped({ startImmediately: true })
    );
    yield* settle;
    return { answerApp, answerLast, app, config, prompting };
  });

  it.effect("give way to the wallet used last when it answers first", () =>
    Effect.gen(function* () {
      const { answerApp, answerLast, app, config, prompting } =
        yield* startInWalletApp();
      expect(app.requests).toContain("wallet_requestPermissions");

      answerLast();
      yield* Fiber.join(prompting);
      expect(getConnection(config)).toMatchObject({
        address: secondAddress,
        chainId: optimism.id,
        status: "connected",
      });

      answerApp();
      yield* settle;
      expect(getConnection(config).address).toBe(secondAddress);
      expect(app.requests).not.toContain("wallet_switchEthereumChain");
    }).pipe(Effect.scoped)
  );

  it.effect("end the wait for the wallet used last when they connect", () =>
    Effect.gen(function* () {
      const { answerApp, answerLast, app, config, prompting } =
        yield* startInWalletApp();
      expect(app.requests).toContain("wallet_requestPermissions");

      answerApp();
      yield* Fiber.join(prompting);
      answerLast();
      yield* settle;

      expect(getConnection(config)).toMatchObject({
        address: firstAddress,
        chainId: optimism.id,
        status: "connected",
      });
    }).pipe(Effect.scoped)
  );

  it.effect("leave the wallet used last its turn after a failed one", () =>
    Effect.gen(function* () {
      const last = makeFakeExtension({ accounts: [secondAddress] });
      const answer = last.silence("eth_accounts");
      const page = makePage();
      page.entries.set("wagmi.recentConnectorId", '"last"');
      const config = load(
        { last, injected: makeFakeExtension({ accounts: [] }) },
        page
      );
      const starting = yield* initialize(config, { isMobileWallet: true }).pipe(
        Effect.forkChild({ startImmediately: true })
      );
      yield* settle;
      yield* TestClock.adjust("5 seconds");
      const prompts = yield* Fiber.join(starting);
      yield* prompts.pipe(Effect.forkScoped({ startImmediately: true }));
      yield* settle;

      answer();
      yield* settle;

      expect(getConnection(config).address).toBe(secondAddress);
    }).pipe(Effect.scoped)
  );

  it.effect("end with a request the wallet declines", () =>
    Effect.gen(function* () {
      const app = makeFakeExtension({ accounts: [] });
      const config = load({ injected: app });

      const prompts = yield* initialize(config, {
        initialChainId: optimism.id,
        isMobileWallet: true,
      });
      yield* prompts;

      expect(getConnection(config).status).toBe("disconnected");
      // Without a wallet, the link's network is the one to connect on.
      expect(config.state.chainId).toBe(optimism.id);
    }).pipe(Effect.scoped)
  );
});

describe("Connecting another wallet", () => {
  it.effect("retires the connections stored beside the last one", () =>
    Effect.gen(function* () {
      const page = makePage();
      const pair = {
        first: makeFakeExtension({ accounts: [firstAddress] }),
        second: makeFakeExtension({ accounts: [secondAddress] }),
      };
      const earlier = load(pair, page);
      earlier.setState((state) => ({
        ...state,
        connections: new Map(
          earlier.connectors.map((stored) => [
            stored.uid,
            {
              accounts: [firstAddress],
              chainId: mainnet.id,
              connector: stored,
            },
          ])
        ),
        current: connector(earlier, "second").uid,
      }));
      page.entries.set("wagmi.recentConnectorId", '"second"');
      const upgraded = load(pair, page);
      yield* settle;
      yield* start(upgraded);

      // The wallet used last is uninstalled.
      const reloaded = load({ first: pair.first }, page);
      yield* start(reloaded);

      expect(getConnection(reloaded).status).toBe("disconnected");
    }).pipe(Effect.scoped)
  );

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

describe("Disconnecting", () => {
  const extensions = () => ({
    first: makeFakeExtension({ accounts: [firstAddress] }),
    second: makeFakeExtension({ accounts: [secondAddress] }),
  });
  /** Whether a page load after `page`'s last one restores a wallet. */
  const reloadedStatus = (page: ReturnType<typeof makePage>) =>
    Effect.gen(function* () {
      const reloaded = load(extensions(), page);
      yield* start(reloaded);
      return getConnection(reloaded).connector?.id;
    });

  it.effect(
    "leaves no wallet connected, though the site has two approved",
    () =>
      Effect.gen(function* () {
        const config = load(extensions());
        yield* start(config);
        expect(getConnection(config).status).toBe("connected");

        yield* wagmiOperations.disconnect(config);

        expect(getConnection(config).status).toBe("disconnected");
        expect(config.state.connections.size).toBe(0);
      }).pipe(Effect.scoped)
  );

  it.effect("ends the wallets connected before it for the next page load", () =>
    Effect.gen(function* () {
      const page = makePage();
      const config = load(extensions(), page);
      for (const id of ["first", "second"]) {
        yield* wagmiOperations.connect(config, {
          connector: connector(config, id),
        });
      }

      yield* wagmiOperations.disconnect(config);

      expect(yield* reloadedStatus(page)).toBeUndefined();
    }).pipe(Effect.scoped)
  );

  /** A page on which an earlier widget version left two wallets connected. */
  const pageWithTwoConnections = () => {
    const page = makePage();
    const config = load(extensions(), page);
    const connections = config.connectors.map(
      (stored, index) =>
        [
          stored.uid,
          {
            accounts: [index === 0 ? firstAddress : secondAddress],
            chainId: mainnet.id,
            connector: stored,
          },
        ] as const
    );
    config.setState((state) => ({
      ...state,
      connections: new Map(connections),
      current: connector(config, "second").uid,
      status: "connected",
    }));
    page.entries.set("wagmi.recentConnectorId", '"second"');
    return page;
  };

  it.effect("holds on every later page load, whatever was stored", () =>
    Effect.gen(function* () {
      const page = pageWithTwoConnections();
      const config = load(extensions(), page);
      // wagmi has read the stored connections by the time wallets start.
      yield* settle;
      yield* start(config);
      expect(getConnection(config).address).toBe(secondAddress);

      yield* wagmiOperations.disconnect(config);

      expect(yield* reloadedStatus(page)).toBeUndefined();
      expect(yield* reloadedStatus(page)).toBeUndefined();
    }).pipe(Effect.scoped)
  );

  it.effect("covers an extension's other name", () =>
    Effect.gen(function* () {
      const page = makePage();
      const extension = makeFakeExtension({ accounts: [firstAddress] });
      const names = { named: extension, announced: extension };
      const config = load(names, page);
      yield* wagmiOperations.connect(config, {
        connector: connector(config, "announced"),
      });
      yield* wagmiOperations.disconnect(config);

      const reloaded = load(names, page);
      yield* start(reloaded);

      expect(getConnection(reloaded).status).toBe("disconnected");
    }).pipe(Effect.scoped)
  );

  it.effect("stops a wallet app's wallet from connecting by itself", () =>
    Effect.gen(function* () {
      const page = makePage();
      const app = makeFakeExtension({ accounts: [firstAddress] });
      const config = load({ injected: app }, page);
      yield* start(config);
      yield* wagmiOperations.disconnect(config);
      const asked = app.requests.length;

      const reloaded = load({ injected: app }, page);
      yield* Effect.flatten(initialize(reloaded, { isMobileWallet: true }));

      expect(app.requests).toHaveLength(asked);
      expect(getConnection(reloaded).status).toBe("disconnected");
    }).pipe(Effect.scoped)
  );

  it.effect("leaves a Safe's own wallet connecting", () =>
    Effect.gen(function* () {
      const page = makePage();
      const config = load(extensions(), page);
      yield* start(config);
      yield* wagmiOperations.disconnect(config);

      // The same site opened as a Safe app, and then on its own again.
      const safe = makeFakeExtension({ accounts: [secondAddress] });
      const inSafe = load({ safe }, page);
      Object.assign(connector(inSafe, "safe"), { type: "safe" });
      yield* start(inSafe);
      expect(getConnection(inSafe).address).toBe(secondAddress);

      expect(yield* reloadedStatus(page)).toBeUndefined();
    }).pipe(Effect.scoped)
  );

  /** The same site opened as a Safe app: one wallet, always authorized. */
  const loadInSafe = (page: ReturnType<typeof makePage>) => {
    const safe = makeFakeExtension({ accounts: [secondAddress] });
    const config = load({ safe }, page);
    Object.assign(connector(config, "safe"), {
      type: "safe",
      isAuthorized: async () => true,
    });
    return config;
  };

  it.effect("spares a Safe the page was opened in before", () =>
    Effect.gen(function* () {
      const page = makePage();
      yield* start(loadInSafe(page));
      const onItsOwn = load(extensions(), page);
      yield* settle;
      yield* start(onItsOwn);
      expect(getConnection(onItsOwn).address).toBe(firstAddress);
      expect(page.entries.has("wagmi.safe.disconnected")).toBe(false);

      const inSafe = loadInSafe(page);
      yield* start(inSafe);
      expect(getConnection(inSafe).address).toBe(secondAddress);
    }).pipe(Effect.scoped)
  );

  it.effect("ignores a Safe marked by an earlier version", () =>
    Effect.gen(function* () {
      const page = makePage();
      page.entries.set("wagmi.safe.disconnected", "true");
      const inSafe = loadInSafe(page);

      yield* start(inSafe);

      expect(getConnection(inSafe).address).toBe(secondAddress);
    }).pipe(Effect.scoped)
  );

  it.effect("ends the connection when the wallet cannot be told", () =>
    Effect.gen(function* () {
      const page = makePage();
      const config = load(extensions(), page, async () => {
        throw new Error("Relay unreachable");
      });
      const first = connector(config, "first");
      yield* wagmiOperations.connect(config, {
        connector: connector(config, "second"),
      });
      yield* wagmiOperations.connect(config, { connector: first });

      yield* wagmiOperations.disconnect(config);

      expect(getConnection(config).status).toBe("disconnected");
      expect(yield* reloadedStatus(page)).toBeUndefined();

      // Choosing the wallet again undoes its disconnect.
      yield* wagmiOperations.connect(config, { connector: first });
      expect(getConnection(config).address).toBe(firstAddress);
      expect(yield* reloadedStatus(page)).toBe("first");
    }).pipe(Effect.scoped)
  );

  it.effect("ends the connection at once when the wallet never answers", () =>
    Effect.gen(function* () {
      const page = makePage();
      const config = load(
        extensions(),
        page,
        () => Promise.withResolvers<void>().promise
      );
      yield* start(config);

      const disconnecting = yield* wagmiOperations
        .disconnect(config)
        .pipe(Effect.forkChild({ startImmediately: true }));
      yield* settle;
      expect(getConnection(config).status).toBe("disconnected");
      expect(page.entries.has("wagmi.recentConnectorId")).toBe(false);

      // The wallet chosen meanwhile stays the one used last.
      yield* wagmiOperations.connect(config, {
        connector: connector(config, "second"),
      });
      yield* TestClock.adjust("5 seconds");
      yield* Fiber.join(disconnecting);
      expect(getConnection(config).address).toBe(secondAddress);
      expect(page.entries.get("wagmi.recentConnectorId")).toBe('"second"');
    }).pipe(Effect.scoped)
  );
});
