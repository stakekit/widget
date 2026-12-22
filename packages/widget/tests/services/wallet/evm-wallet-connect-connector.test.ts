/**
 * An EVM WalletConnect connection from the choice in the picker to the logout,
 * over the real connector and wagmi: only the SDK's provider is a fake.
 */
import { describe, expect, it } from "@effect/vitest";
import type { Config } from "@wagmi/core";
import { getConnection } from "@wagmi/core/actions";
import { Effect, Fiber, FiberSet, Queue, Schema } from "effect";
import { TestClock } from "effect/testing";
import { mainnet, polygon } from "viem/chains";
import { afterEach, vi } from "vitest";

import { pageStorage } from "../../../src/services/persistence/page-storage.ts";
import type { WalletConnectConnectorParameters } from "../../../src/services/wallet/internal/adapters/evm/wallet-connect-connector.ts";
import { wagmiOperations } from "../../../src/services/wallet/internal/platform/wagmi-operations.ts";
import type { WalletConnectPresentation } from "../../../src/services/wallet/internal/platform/wallet-connect-presentation.ts";
import { CaipChainId } from "../../../src/services/wallet/internal/platform/wallet-connect-protocol.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { makePage } from "../../support/fake-extension.ts";
import {
  makeFakeEvmProvider,
  mountEvmWallets,
} from "../../support/wallet-connect-evm-provider.ts";
import {
  makeTestWalletConnect,
  walletConnectSession,
} from "../../support/wallet-connect.ts";

const mainnetAccount = "0x0000000000000000000000000000000000000001";
const polygonAccount = "0x0000000000000000000000000000000000000002";

const mount = Effect.fnUntraced(function* (
  provider: WalletConnectConnectorParameters["provider"],
  presentation?: WalletConnectPresentation
) {
  const page = makePage();
  const config = yield* mountEvmWallets(provider, [mainnet, polygon], {
    storage: page.storage,
    runWalletEffect: yield* FiberSet.makeRuntimePromise(),
    ...(presentation && { presentation }),
  });
  return { config, page };
});

// Where `mountEvmWallets` puts them: they share a provider.
const metaMask = 0;
const walletConnect = 1;
const ledger = 2;

const connect = (config: Config, wallet: number, chainId?: number) =>
  wagmiOperations.connect(config, {
    connector: config.connectors[wallet]!,
    ...(chainId !== undefined && { chainId }),
  });

/** Lets the promises an answer leads to run, in real time. */
const settle = Effect.promise(async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, 20);
  await promise;
});

describe("Connecting an EVM wallet over WalletConnect", () => {
  it.effect("connects on the asked chain when the wallet lists another", () =>
    Effect.gen(function* () {
      const provider = makeFakeEvmProvider({
        approved: [
          `eip155:${mainnet.id}:${mainnetAccount}`,
          `eip155:${polygon.id}:${polygonAccount}`,
        ],
      });
      const { config } = yield* mount(async () => provider);

      yield* connect(config, walletConnect, polygon.id);

      expect(getConnection(config)).toMatchObject({
        address: polygonAccount,
        chainId: polygon.id,
        status: "connected",
      });
    }).pipe(Effect.scoped)
  );

  it.effect("stays on the approved chain when the wallet has no other", () =>
    Effect.gen(function* () {
      const provider = makeFakeEvmProvider({ accounts: [mainnetAccount] });
      const { config } = yield* mount(async () => provider);

      yield* connect(config, walletConnect, polygon.id);

      expect(getConnection(config)).toMatchObject({
        address: mainnetAccount,
        chainId: mainnet.id,
        status: "connected",
      });
      // The user's own switch still says why it failed.
      expect(
        yield* Effect.flip(
          wagmiOperations.switchChain(config, { chainId: polygon.id })
        )
      ).toMatchObject({
        operation: "switch-chain",
        cause: { details: "Unsupported chains" },
      });
    }).pipe(Effect.scoped)
  );

  it.effect("loads the provider again after a failed load", () =>
    Effect.gen(function* () {
      const provider = makeFakeEvmProvider({ accounts: [mainnetAccount] });
      let loads = 0;
      const { config } = yield* mount(async () => {
        loads += 1;
        if (loads === 1) throw new Error("chunk failed");
        return provider;
      });
      yield* Effect.flip(connect(config, walletConnect));

      yield* connect(config, ledger);

      expect(getConnection(config).address).toBe(mainnetAccount);
    }).pipe(Effect.scoped)
  );
});

/** Where the SDK looks for the app to reopen on each request. */
const reopenedApp = () =>
  pageStorage().getItem("WALLETCONNECT_DEEPLINK_CHOICE");

describe("The app an EVM wallet's requests reopen", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** The choice of MetaMask, without its extension, in a page's picker. */
  const chooseMetaMask = Effect.fnUntraced(function* (device: {
    readonly userAgent: string;
    readonly coarsePointer: boolean;
  }) {
    const page = {
      location: { origin: "https://host.test" },
      matchMedia: () => ({ matches: device.coarsePointer }),
    };
    vi.stubGlobal("window", Object.assign(page, { parent: page }));
    vi.stubGlobal("navigator", { userAgent: device.userAgent });
    const approval = Promise.withResolvers<void>();
    const provider = makeFakeEvmProvider({
      accounts: [mainnetAccount],
      approve: async (native) => {
        native.emit("display_uri", "wc:proposal@2");
        await approval.promise;
      },
    });
    const { modal, presentation, protocol, signClient } =
      yield* makeTestWalletConnect();
    const { config } = yield* mount(async () => provider, presentation);
    const connecting = yield* connect(config, metaMask).pipe(
      Effect.forkScoped({ startImmediately: true })
    );
    yield* Queue.take(modal.opened);
    approval.resolve();
    yield* Fiber.join(connecting);
    /** Connects Phantom instead, by picking its app in AppKit. */
    const choosePhantom = Effect.gen(function* () {
      const connecting = yield* protocol
        .connect({
          namespace: "solana",
          chains: [solanaChain],
          requiredMethods: [],
        })
        .pipe(Effect.forkScoped({ startImmediately: true }));
      yield* Queue.take(modal.opened);
      pageStorage().setItem("WALLETCONNECT_DEEPLINK_CHOICE", phantom);
      signClient.approve(
        walletConnectSession({
          topic: "solana-topic",
          namespace: "solana",
          accounts: [`${solanaChain}:payer`],
        })
      );
      yield* Fiber.join(connecting);
    });
    return { choosePhantom, config, modal, presentation, provider };
  });
  const phone = { userAgent: "iPhone", coarsePointer: true };
  const solanaChain = Schema.decodeSync(CaipChainId)(
    "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"
  );
  const phantom = '{"name":"Phantom","href":"phantom://"}';

  it.live("is its own again once its live session is reused", () =>
    Effect.gen(function* () {
      const { choosePhantom, config } = yield* chooseMetaMask(phone);
      yield* choosePhantom;
      expect(reopenedApp()).toBe(phantom);

      // Its session is still alive, so no QR is shown.
      config.setState((state) => ({
        ...state,
        connections: new Map(),
        current: null,
      }));
      yield* connect(config, metaMask);

      expect(reopenedApp()).toContain("MetaMask");
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("leaves the next wallet's alone when its session ends", () =>
    Effect.gen(function* () {
      const { choosePhantom, provider } = yield* chooseMetaMask(phone);
      yield* choosePhantom;

      provider.emit("session_delete", { topic: "topic" });

      expect(reopenedApp()).toBe(phantom);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("is the one chosen on a phone, until the user logs out", () =>
    Effect.gen(function* () {
      const { config } = yield* chooseMetaMask(phone);
      expect(reopenedApp()).toBe(
        '{"name":"MetaMask","href":"https://metamask.app.link/"}'
      );

      yield* wagmiOperations.disconnect(config);
      expect(reopenedApp()).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("is forgotten once the wallet ends the session", () =>
    Effect.gen(function* () {
      const { provider } = yield* chooseMetaMask(phone);
      expect(reopenedApp()).not.toBeNull();

      provider.emit("session_delete", { topic: "topic" });

      expect(reopenedApp()).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("is not an ended session's after a late approval", () =>
    Effect.gen(function* () {
      const { modal, presentation } = yield* chooseMetaMask(phone);
      // The session expired while no page was open: the next page has none.
      const approval = Promise.withResolvers<void>();
      const provider = makeFakeEvmProvider({
        accounts: [mainnetAccount],
        approve: async (native) => {
          native.emit("display_uri", "wc:proposal@2");
          await approval.promise;
        },
      });
      const { config } = yield* mount(async () => provider, presentation);
      const dismissed = yield* connect(config, walletConnect).pipe(
        Effect.flip,
        Effect.forkScoped({ startImmediately: true })
      );
      yield* Queue.take(modal.opened);
      yield* Effect.promise(() => modal.modal.close());
      yield* Fiber.join(dismissed);
      approval.resolve();
      yield* settle;

      // Approved by now, so no QR is shown.
      yield* connect(config, walletConnect);

      expect(getConnection(config).status).toBe("connected");
      expect(reopenedApp()).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("is none on a laptop with a touchscreen", () =>
    Effect.gen(function* () {
      // Its document knows touch events, as a phone's does.
      vi.stubGlobal("document", { createEvent: () => ({}) });
      yield* chooseMetaMask({ userAgent: "Windows NT", coarsePointer: false });

      expect(reopenedApp()).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});

/** A connected wallet whose relay has not acknowledged the user's logout. */
const loggingOut = Effect.gen(function* () {
  const relay = Promise.withResolvers<void>();
  let approvals = 0;
  const provider = makeFakeEvmProvider({
    accounts: [mainnetAccount],
    approve: async () => {
      approvals += 1;
    },
    acknowledgeEnd: () => relay.promise,
  });
  const { config, page } = yield* mount(async () => provider);
  yield* connect(config, walletConnect);
  const logout = yield* wagmiOperations
    .disconnect(config)
    .pipe(Effect.forkScoped({ startImmediately: true }));
  yield* settle;
  const reconnecting = yield* connect(config, ledger).pipe(
    Effect.forkScoped({ startImmediately: true })
  );
  yield* settle;
  return {
    approvals: () => approvals,
    config,
    logout,
    page,
    provider,
    reconnecting,
    relay,
  };
});

describe("Reconnecting EVM WalletConnect during its logout", () => {
  it.effect("asks for a new approval once the old session ended", () =>
    Effect.gen(function* () {
      const attempt = yield* loggingOut;
      expect(attempt.approvals()).toBe(1);

      attempt.relay.resolve();
      yield* Fiber.join(attempt.reconnecting);
      yield* Fiber.join(attempt.logout);

      expect(attempt.approvals()).toBe(2);
      expect(attempt.provider.session).toBeDefined();
      expect(getConnection(attempt.config).address).toBe(mainnetAccount);
      expect(
        attempt.page.entries.get("wagmi.walletConnect.requestedChains")
      ).toBe(`[${mainnet.id},${polygon.id}]`);
      // The new connection still hears the wallet.
      attempt.provider.emit("accountsChanged", [polygonAccount]);
      expect(getConnection(attempt.config).address).toBe(polygonAccount);
    }).pipe(Effect.scoped)
  );

  it.effect("fails when the relay stays silent, and can be tried again", () =>
    Effect.gen(function* () {
      const attempt = yield* loggingOut;

      yield* TestClock.adjust("5 seconds");
      expect(
        yield* Effect.flip(Fiber.join(attempt.reconnecting))
      ).toMatchObject({ operation: "connect" });
      expect(getConnection(attempt.config).status).toBe("disconnected");

      attempt.relay.resolve();
      yield* settle;
      yield* connect(attempt.config, walletConnect);
      expect(attempt.approvals()).toBe(2);
    }).pipe(Effect.scoped)
  );
});
