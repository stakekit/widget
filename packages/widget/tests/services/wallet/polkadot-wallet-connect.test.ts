import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, FiberSet, Queue } from "effect";
import { vi } from "vitest";

import { substrateChainsMap } from "../../../src/services/wallet/internal/adapters/substrate/chains.ts";
import { getSubstrateConnectors } from "../../../src/services/wallet/internal/adapters/substrate/substrate-connector.ts";
import {
  WalletIntegrationError,
  WalletNotAvailableError,
} from "../../../src/services/wallet/wallet-errors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { signWithConnector } from "../../support/connector-signer.ts";
import {
  type FakeSignClient,
  makeFakeSignClient,
  makeTestWalletConnect,
  walletConnectSession,
} from "../../support/wallet-connect.ts";

const polkadotChain = "polkadot:68d56f15f85d3136970ec16946040bc1";
const bittensorChain = "polkadot:2f0555cc76fc2840a25a6ea3b9637146";
/**
 * Alice (public key 0xd43593c7…a56da27d) in the generic Substrate (42) and
 * Polkadot (0) SS58 formats.
 */
const alice = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY";
const alicePolkadot = "15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5";
/** Bob (public key 0x8eaf0415…94f26a48) in the generic Substrate format. */
const bob = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty";
const methods = ["polkadot_signTransaction", "polkadot_signMessage"];
const uri = "wc:proposal-1@2?relay-protocol=irn&symKey=00";

const polkadotSession = (
  topic = "polkadot-topic",
  accounts = [`${polkadotChain}:${alicePolkadot}`]
) => walletConnectSession({ topic, namespace: "polkadot", accounts, methods });

const solanaSession = walletConnectSession({
  topic: "solana-topic",
  namespace: "solana",
  accounts: ["solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:solana-account"],
  methods: ["solana_signTransaction"],
});

const signerPayload = {
  address: alice,
  blockHash: "0x01",
  blockNumber: "0x02",
  era: "0x03",
  genesisHash: substrateChainsMap.polkadot.genesisHash,
  metadataRpc: "0x04",
  method: "0x05",
  nonce: "0x06",
  signedExtensions: ["CheckNonce"],
  specVersion: "0x07",
  tip: "0x08",
  transactionVersion: "0x09",
  version: 4,
};

type Connector = {
  connect: (args?: {
    chainId?: number;
    isReconnecting?: boolean;
  }) => Promise<{ accounts: ReadonlyArray<string>; chainId: number }>;
  disconnect: () => Promise<void>;
  getAccounts: () => Promise<ReadonlyArray<string>>;
  getChainId: () => Promise<number>;
  isAuthorized: () => Promise<boolean>;
  switchChain: (args: { chainId: number }) => Promise<unknown>;
};

/** wagmi's storage over `items`, which survive a reload. */
const storageOver = (items: Map<string, unknown>) => ({
  getItem: async (key: string) => items.get(key) ?? null,
  setItem: async (key: string, value: unknown) => {
    items.set(key, value);
  },
  removeItem: async (key: string) => {
    items.delete(key);
  },
});

/**
 * The Substrate WalletConnect wagmi connector over the real protocol and fake
 * SignClient/AppKit. `storage` items survive across connectors to model reloads.
 */
const makeFixture = Effect.fn("makePolkadotWalletConnectFixture")(function* (
  options: {
    readonly signClient?: FakeSignClient;
    readonly storage?: Map<string, unknown>;
  } = {}
) {
  const walletConnect = yield* makeTestWalletConnect(options.signClient);
  const runWalletEffect = yield* FiberSet.makeRuntimePromise();
  const storage = options.storage ?? new Map<string, unknown>();
  const group = yield* getSubstrateConnectors({
    chains: [substrateChainsMap.polkadot, substrateChainsMap.bittensor],
    walletConnectProtocol: walletConnect.protocol,
    runWalletEffect,
  });
  const emitter = { emit: vi.fn() };
  const wallet = group.wallets[0]?.({} as never);
  if (!wallet) return yield* Effect.die("Substrate WalletConnect missing");
  const connector = wallet.createConnector({} as never)({
    emitter,
    storage: storageOver(storage),
  } as never) as unknown as Connector;
  return { ...walletConnect, connector, emitter, storage, wallet };
});

const connect = (
  connector: Connector,
  args?: { readonly chainId?: number; readonly isReconnecting?: boolean }
) =>
  Effect.tryPromise({
    try: () => connector.connect(args),
    catch: (cause) =>
      cause instanceof WalletIntegrationError
        ? cause
        : new WalletIntegrationError({
            cause,
            operation: "test-substrate-connect",
            message: "Substrate connection failed",
          }),
  });

const sign = (
  connector: Connector,
  tx: Partial<typeof signerPayload> = {},
  owner = alicePolkadot
) =>
  signWithConnector(connector, {
    address: owner,
    network: "polkadot",
    tx: JSON.stringify({
      metadataRpc: "0x04",
      specName: "statemint",
      specVersion: 7,
      tx: { ...signerPayload, ...tx },
    }),
  });

const signedExtrinsic = (signedTx: string) => ({
  broadcasted: false,
  signedTx,
});

/** Connects through an approved QR proposal. */
const connected = Effect.fn("connectedPolkadotWalletConnect")(function* (
  sessions: ReadonlyArray<unknown> = []
) {
  const fixture = yield* makeFixture({
    signClient: makeFakeSignClient({ sessions }),
  });
  const connecting = yield* connect(fixture.connector).pipe(
    Effect.forkScoped({ startImmediately: true })
  );
  yield* Queue.take(fixture.modal.opened);
  fixture.signClient.approve(polkadotSession());
  yield* Fiber.join(connecting);
  return fixture;
});

describe("Polkadot WalletConnect connector", () => {
  it.live(
    "proposes every configured chain, presents the URI and resolves the approved account",
    () =>
      Effect.gen(function* () {
        const { connector, modal, signClient, wallet } = yield* makeFixture();
        const connecting = yield* connect(connector).pipe(
          Effect.forkScoped({ startImmediately: true })
        );

        expect(yield* Queue.take(modal.opened)).toBe(uri);
        const namespace = {
          chains: [polkadotChain, bittensorChain],
          methods,
          events: ["accountsChanged", "chainChanged", "connect"],
        };
        expect(signClient.state.proposals).toEqual([
          {
            requiredNamespaces: { polkadot: namespace },
            optionalNamespaces: { polkadot: namespace },
          },
        ]);
        signClient.approve(polkadotSession());

        expect(yield* Fiber.join(connecting)).toEqual({
          accounts: [alicePolkadot],
          chainId: substrateChainsMap.polkadot.wagmiChain.id,
        });
        expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
          alicePolkadot,
        ]);
        expect(wallet.id).toBe("walletconnect");
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "reports the first configured chain the wallet approved accounts on",
    () =>
      Effect.gen(function* () {
        const { connector, modal, signClient } = yield* makeFixture();
        const connecting = yield* connect(connector).pipe(
          Effect.forkScoped({ startImmediately: true })
        );
        yield* Queue.take(modal.opened);
        signClient.approve(
          polkadotSession("bittensor-topic", [`${bittensorChain}:${alice}`])
        );

        const bittensor = substrateChainsMap.bittensor.wagmiChain.id;
        expect(yield* Fiber.join(connecting)).toEqual({
          accounts: [alice],
          chainId: bittensor,
        });
        expect(yield* Effect.promise(() => connector.getChainId())).toBe(
          bittensor
        );
        expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
          alice,
        ]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("connects on the requested chain when the wallet approved it", () =>
    Effect.gen(function* () {
      const bittensor = substrateChainsMap.bittensor.wagmiChain.id;
      const { connector, modal, signClient } = yield* makeFixture();
      const connecting = yield* connect(connector, { chainId: bittensor }).pipe(
        Effect.forkScoped({ startImmediately: true })
      );
      yield* Queue.take(modal.opened);
      signClient.approve(
        polkadotSession("both-topic", [
          `${polkadotChain}:${alicePolkadot}`,
          `${bittensorChain}:${alice}`,
        ])
      );

      expect(yield* Fiber.join(connecting)).toEqual({
        accounts: [alice],
        chainId: bittensor,
      });
      expect(yield* Effect.promise(() => connector.getChainId())).toBe(
        bittensor
      );
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "restores an unexpired session after reload without presenting a QR",
    () =>
      Effect.gen(function* () {
        const { signClient, storage } = yield* connected([solanaSession]);
        const proposals = signClient.state.proposals.length;
        const { connector, modal } = yield* makeFixture({
          storage,
          signClient,
        });

        expect(yield* Effect.promise(() => connector.isAuthorized())).toBe(
          true
        );
        expect(
          yield* Effect.promise(() =>
            connector.connect({ isReconnecting: true })
          )
        ).toMatchObject({ accounts: [alicePolkadot] });
        expect(signClient.state.proposals).toHaveLength(proposals);
        expect(modal.state.visible).toBeUndefined();
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("restores the chain it was on after reload", () =>
    Effect.gen(function* () {
      const bittensor = substrateChainsMap.bittensor.wagmiChain.id;
      const polkadot = substrateChainsMap.polkadot.wagmiChain.id;
      const signClient = makeFakeSignClient({
        sessions: [
          polkadotSession("both-topic", [
            `${polkadotChain}:${alicePolkadot}`,
            `${bittensorChain}:${alice}`,
          ]),
        ],
      });
      const before = yield* makeFixture({ signClient });
      yield* connect(before.connector, { chainId: bittensor });
      const reloaded = Effect.gen(function* () {
        const { connector } = yield* makeFixture({
          signClient,
          storage: before.storage,
        });
        return yield* connect(connector, { isReconnecting: true });
      });

      expect(yield* reloaded).toEqual({
        accounts: [alice],
        chainId: bittensor,
      });

      yield* Effect.promise(() =>
        before.connector.switchChain({ chainId: polkadot })
      );
      expect(yield* reloaded).toEqual({
        accounts: [alicePolkadot],
        chainId: polkadot,
      });
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("does not restore without a usable polkadot session", () =>
    Effect.gen(function* () {
      const { storage } = yield* connected();
      const { connector, modal, signClient } = yield* makeFixture({
        storage,
        signClient: makeFakeSignClient({
          sessions: [
            solanaSession,
            { ...polkadotSession("expired-topic"), expiry: 1 },
            walletConnectSession({
              topic: "no-signing-topic",
              namespace: "polkadot",
              accounts: [`${polkadotChain}:${alicePolkadot}`],
              methods: ["polkadot_signMessage"],
            }),
            polkadotSession("other-chain-topic", [
              `polkadot:e143f23803ac50e8f6f8e62695d1ce9e:${alice}`,
            ]),
          ],
        }),
      });

      expect(yield* Effect.promise(() => connector.isAuthorized())).toBe(false);
      expect(
        yield* Effect.flip(connect(connector, { isReconnecting: true }))
      ).toMatchObject({ operation: "substrate-reconnect" });
      expect(signClient.state.proposals).toEqual([]);
      expect(modal.state.visible).toBeUndefined();
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "does not restore after an explicit disconnect and keeps other sessions",
    () =>
      Effect.gen(function* () {
        const { connector, signClient, storage } = yield* makeFixture({
          signClient: makeFakeSignClient({
            sessions: [solanaSession, polkadotSession("existing-topic")],
          }),
        });
        // An existing session is reused instead of proposing again.
        expect(yield* Effect.promise(() => connector.connect())).toMatchObject({
          accounts: [alicePolkadot],
        });
        expect(signClient.state.proposals).toEqual([]);

        yield* Effect.promise(() => connector.disconnect());

        expect(signClient.state.disconnects).toEqual(["existing-topic"]);
        expect(signClient.state.sessions).toContainEqual(solanaSession);

        const reloaded = yield* makeFixture({ signClient, storage });
        expect(
          yield* Effect.promise(() => reloaded.connector.isAuthorized())
        ).toBe(false);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("emits a wagmi disconnect when the wallet ends the session", () =>
    Effect.gen(function* () {
      const { connector, emitter, signClient } = yield* connected([
        solanaSession,
      ]);
      emitter.emit.mockClear();

      signClient.end("solana-topic");
      expect(emitter.emit).not.toHaveBeenCalledWith("disconnect");

      signClient.end("polkadot-topic");
      expect(emitter.emit).toHaveBeenCalledWith("disconnect");
      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "signs through polkadot_signTransaction with the session's address format",
    () =>
      Effect.gen(function* () {
        const { connector, signClient } = yield* connected();
        signClient.state.respond = async () => ({
          id: 1,
          signature: "0xsignature",
          signedTransaction: "0xsigned-extrinsic",
        });

        expect(yield* sign(connector)).toEqual(
          signedExtrinsic("0xsigned-extrinsic")
        );
        expect(signClient.state.requests).toEqual([
          {
            topic: "polkadot-topic",
            chainId: polkadotChain,
            request: {
              method: "polkadot_signTransaction",
              params: {
                address: alicePolkadot,
                transactionPayload: {
                  ...signerPayload,
                  address: alicePolkadot,
                  withSignedTransaction: true,
                },
              },
            },
          },
        ]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "treats a null signedTransaction as absent and encodes the extrinsic locally",
    () =>
      Effect.gen(function* () {
        const { connector, signClient } = yield* connected();
        signClient.state.respond = async () => ({
          id: 1,
          signature: "0xsignature",
          signedTransaction: null,
        });

        // The fixture's metadata is not real, so local encoding itself fails:
        // the response decoded and reached the encoder instead of failing
        // WalletConnect response decoding.
        expect(yield* Effect.flip(sign(connector))).toMatchObject({
          cause: {
            message: "Failed to sign transaction",
            operation: "substrate-sign",
          },
        });
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "matches the signer to a session account by public key, not address text",
    () =>
      Effect.gen(function* () {
        const { connector, signClient } = yield* connected();
        signClient.state.respond = async () => ({
          id: 1,
          signature: "0xsignature",
          signedTransaction: "0xsigned-extrinsic",
        });
        const signAs = (address: string) => sign(connector, { address });

        expect(
          yield* signAs(
            "0xd43593c715fdd31c61141abd04a99fd6822c8558854ccde39a5684e7a56da27d"
          )
        ).toEqual(signedExtrinsic("0xsigned-extrinsic"));
        expect(signClient.state.requests).toMatchObject([
          { request: { params: { address: alicePolkadot } } },
        ]);

        for (const foreign of [bob, "not-an-address", "0xd43593c7"]) {
          expect(yield* Effect.flip(signAs(foreign))).toMatchObject({
            cause: { operation: "substrate-sign" },
          });
        }
        expect(signClient.state.requests).toHaveLength(1);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("rejects malformed responses and foreign signers", () =>
    Effect.gen(function* () {
      const { connector, signClient } = yield* connected();
      signClient.state.respond = async () => ({ signature: 42 });

      expect(yield* Effect.flip(sign(connector))).toMatchObject({
        _tag: "WalletSigningError",
      });
      expect(
        yield* Effect.flip(
          sign(connector, {
            genesisHash: substrateChainsMap.bittensor.genesisHash,
          })
        )
      ).toMatchObject({ cause: { operation: "substrate-sign" } });
      expect(signClient.state.requests).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("surfaces a wallet rejection as a cancellation", () =>
    Effect.gen(function* () {
      const { connector, signClient } = yield* connected();
      signClient.state.respond = async () => {
        throw { code: 5000, message: "User rejected" };
      };

      expect((yield* Effect.flip(sign(connector)))._tag).toBe(
        "WalletRequestCancelledError"
      );
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});

describe("Substrate extension wallets", () => {
  type Subscriber = (accounts: ReadonlyArray<{ address: string }>) => void;

  /** A polkadot{.js}-style extension as it appears in `window.injectedWeb3`. */
  const fakeExtension = ({
    accounts = [alice],
    signer,
  }: {
    readonly accounts?: ReadonlyArray<string>;
    readonly signer?: unknown;
  } = {}) => {
    const subscribers = new Set<Subscriber>();
    const enabledBy: Array<string> = [];
    const signPayload = vi.fn(
      async (_payload: unknown): Promise<Record<string, unknown>> => ({
        id: 1,
        signature: "0xsignature",
      })
    );
    const injectedAccounts = (addresses: ReadonlyArray<string>) =>
      addresses.map((address) => ({ address, name: "Account" }));
    return {
      enabledBy,
      subscribers,
      signPayload,
      /** The user changes which accounts the extension shares. */
      changeAccounts: (addresses: ReadonlyArray<string>) => {
        for (const subscriber of subscribers) {
          subscriber(injectedAccounts(addresses));
        }
      },
      injected: {
        version: "1.0.0",
        enable: async (appName: string) => {
          enabledBy.push(appName);
          return {
            accounts: {
              get: async () => injectedAccounts(accounts),
              subscribe: (subscriber: Subscriber) => {
                subscribers.add(subscriber);
                return () => {
                  subscribers.delete(subscriber);
                };
              },
            },
            signer: signer ?? { signPayload },
          };
        },
      },
    };
  };

  const substrateGroup = Effect.fn("substrateGroup")(function* () {
    return yield* getSubstrateConnectors({
      chains: [substrateChainsMap.polkadot, substrateChainsMap.bittensor],
      walletConnectProtocol: (yield* makeTestWalletConnect()).protocol,
      runWalletEffect: yield* FiberSet.makeRuntimePromise(),
    });
  });

  /**
   * The Talisman descriptor and connector, with `window` faked per test.
   * `connectorOf` builds another connector over the same storage, as a reload
   * or another wallet has it.
   */
  const talisman = Effect.fn("talismanExtension")(function* () {
    const injectedWeb3: Record<string, unknown> = {};
    vi.stubGlobal("window", { injectedWeb3 });
    yield* Effect.addFinalizer(() => Effect.sync(() => vi.unstubAllGlobals()));
    const group = yield* substrateGroup();
    const storage = storageOver(new Map());
    const descriptorOf = (id: string) => {
      const descriptor = group.wallets
        .map((wallet) => wallet({} as never))
        .find((wallet) => wallet.id === id);
      if (!descriptor) throw new Error(`${id} missing`);
      return descriptor;
    };
    const connectorOf = (id: string) =>
      descriptorOf(id).createConnector({} as never)({
        emitter: { emit: vi.fn() },
        storage,
      } as never) as unknown as Connector;
    return {
      connector: connectorOf("talisman"),
      connectorOf,
      descriptor: descriptorOf("talisman"),
      injectedWeb3,
    } as const;
  });

  /** What `promise` rejected with; undefined when it resolved. */
  const rejection = (promise: Promise<unknown>) =>
    Effect.promise(() =>
      promise.then(
        () => undefined,
        (error: unknown) => error
      )
    );

  it.live("keeps the Talisman and SubWallet ids, names and install links", () =>
    Effect.gen(function* () {
      const group = yield* substrateGroup();
      const descriptors = group.wallets.map((wallet) => {
        const { id, name, availability } = wallet({} as never);
        return {
          id,
          name,
          installUrl:
            availability._tag === "Injected"
              ? availability.installUrl
              : undefined,
        };
      });

      expect(descriptors).toEqual([
        { id: "walletconnect", name: "WalletConnect", installUrl: undefined },
        {
          id: "talisman",
          name: "Talisman",
          installUrl:
            "https://chromewebstore.google.com/detail/talisman-wallet/fijngjgcjhjmmpcmkeiomlglpeiijkld",
        },
        {
          id: "subwallet-js",
          name: "SubWallet",
          installUrl:
            "https://chromewebstore.google.com/detail/subwallet-polkadot-wallet/onhogfjeacnfoofkfgppdlbmlmnplgbn",
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("detects the extension each time it is asked", () =>
    Effect.gen(function* () {
      const { descriptor, injectedWeb3 } = yield* talisman();
      const { availability } = descriptor;
      if (availability._tag !== "Injected") {
        return yield* Effect.die("Talisman is not an injected wallet");
      }

      expect(yield* availability.detect).toBe(false);
      injectedWeb3.talisman = { enable: async () => ({}) };
      expect(yield* availability.detect).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("reports a missing extension as not available on connect", () =>
    Effect.gen(function* () {
      const { connector } = yield* talisman();

      expect(yield* rejection(connector.connect())).toEqual(
        new WalletNotAvailableError({ walletId: "talisman" })
      );
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("enables the extension and connects with its accounts", () =>
    Effect.gen(function* () {
      const { connector, injectedWeb3 } = yield* talisman();
      const extension = fakeExtension();
      injectedWeb3.talisman = extension.injected;

      expect(yield* Effect.promise(() => connector.connect())).toEqual({
        accounts: [alice],
        chainId: substrateChainsMap.polkadot.wagmiChain.id,
      });
      expect(extension.enabledBy).toEqual(["Talisman"]);
      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        alice,
      ]);

      // Connecting again reuses the enabled extension.
      expect(yield* Effect.promise(() => connector.connect())).toMatchObject({
        accounts: [alice],
      });
      expect(extension.enabledBy).toEqual(["Talisman"]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("does not connect when the extension shares no account", () =>
    Effect.gen(function* () {
      const { connector, injectedWeb3 } = yield* talisman();
      injectedWeb3.talisman = fakeExtension({ accounts: [] }).injected;

      expect(yield* rejection(connector.connect())).toMatchObject({
        _tag: "NoSharedAccountError",
      });
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("follows the extension's account changes until disconnect", () =>
    Effect.gen(function* () {
      const { connector, injectedWeb3 } = yield* talisman();
      const extension = fakeExtension();
      injectedWeb3.talisman = extension.injected;
      yield* Effect.promise(() => connector.connect());

      extension.changeAccounts([bob, alice]);
      expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
        bob,
        alice,
      ]);

      yield* Effect.promise(() => connector.disconnect());
      expect(extension.subscribers.size).toBe(0);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("restores the chain it was on after reload", () =>
    Effect.gen(function* () {
      const bittensor = substrateChainsMap.bittensor.wagmiChain.id;
      const { connector, connectorOf, injectedWeb3 } = yield* talisman();
      injectedWeb3.talisman = fakeExtension().injected;
      yield* Effect.promise(() => connector.connect({ chainId: bittensor }));

      const reloaded = connectorOf("talisman");

      expect(yield* Effect.promise(() => reloaded.isAuthorized())).toBe(true);
      expect(
        yield* Effect.promise(() => reloaded.connect({ isReconnecting: true }))
      ).toEqual({ accounts: [alice], chainId: bittensor });
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("does not ask again after the user declined at page load", () =>
    Effect.gen(function* () {
      const { connector, connectorOf, injectedWeb3 } = yield* talisman();
      const { injected } = fakeExtension();
      injectedWeb3.talisman = injected;
      yield* Effect.promise(() => connector.connect());

      // The user removed the site while the page was closed.
      const reloaded = connectorOf("talisman");
      injectedWeb3.talisman = {
        enable: async () => {
          throw new Error("Extension is locked");
        },
      };
      yield* rejection(reloaded.connect({ isReconnecting: true }));
      expect(yield* Effect.promise(() => reloaded.isAuthorized())).toBe(true);

      injectedWeb3.talisman = {
        enable: async () => {
          throw new Error("Rejected");
        },
      };
      yield* rejection(reloaded.connect({ isReconnecting: true }));
      expect(yield* Effect.promise(() => reloaded.isAuthorized())).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("does not ask again after a page load shared no account", () =>
    Effect.gen(function* () {
      const { connector, connectorOf, injectedWeb3 } = yield* talisman();
      injectedWeb3.talisman = fakeExtension().injected;
      yield* Effect.promise(() => connector.connect());

      // The user hid every account while the page was closed.
      const reloaded = connectorOf("talisman");
      injectedWeb3.talisman = fakeExtension({ accounts: [] }).injected;
      yield* rejection(reloaded.connect({ isReconnecting: true }));

      expect(yield* Effect.promise(() => reloaded.isAuthorized())).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("does not restore after the extension stopped sharing accounts", () =>
    Effect.gen(function* () {
      const { connector, connectorOf, injectedWeb3 } = yield* talisman();
      const extension = fakeExtension();
      injectedWeb3.talisman = extension.injected;
      yield* Effect.promise(() => connector.connect());

      extension.changeAccounts([]);

      expect(
        yield* Effect.promise(() => connectorOf("talisman").isAuthorized())
      ).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "keeps the connected wallet restorable when an abandoned connect is approved later",
    () =>
      Effect.gen(function* () {
        const { connector, connectorOf, injectedWeb3 } = yield* talisman();
        const approval = Promise.withResolvers<void>();
        const { injected } = fakeExtension();
        injectedWeb3.talisman = {
          enable: (appName: string) =>
            approval.promise.then(() => injected.enable(appName)),
        };
        injectedWeb3["subwallet-js"] = fakeExtension().injected;
        const abandoned = connector.connect();
        const subwallet = connectorOf("subwallet-js");
        yield* Effect.promise(() => subwallet.connect());

        approval.resolve();
        yield* Effect.promise(() => abandoned);

        expect(yield* Effect.promise(() => subwallet.isAuthorized())).toBe(
          true
        );
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "restores a connection while the page loads before the extension injects",
    () =>
      Effect.gen(function* () {
        const { connector, connectorOf, injectedWeb3 } = yield* talisman();
        const { injected } = fakeExtension();
        injectedWeb3.talisman = injected;
        yield* Effect.promise(() => connector.connect());
        // After reload the page is still loading and Talisman has not injected.
        delete injectedWeb3.talisman;
        const loadingDocument = Object.assign(new EventTarget(), {
          readyState: "loading" as DocumentReadyState,
        });
        vi.stubGlobal("document", loadingDocument);

        const reloaded = connectorOf("talisman");
        expect(yield* Effect.promise(() => reloaded.isAuthorized())).toBe(true);
        const restored = connect(reloaded, { isReconnecting: true });
        const restoring = yield* restored.pipe(
          Effect.forkScoped({ startImmediately: true })
        );
        yield* Effect.sleep("10 millis");
        injectedWeb3.talisman = injected;
        loadingDocument.readyState = "complete";
        loadingDocument.dispatchEvent(new Event("readystatechange"));

        expect(yield* Fiber.join(restoring)).toMatchObject({
          accounts: [alice],
        });
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("returns the extrinsic the extension signed", () =>
    Effect.gen(function* () {
      const { connector, injectedWeb3 } = yield* talisman();
      const extension = fakeExtension();
      injectedWeb3.talisman = extension.injected;
      yield* Effect.promise(() => connector.connect());

      extension.signPayload.mockResolvedValueOnce({
        id: 1,
        signature: "0xsignature",
        signedTransaction: "0xsigned-extrinsic",
      });
      expect(yield* sign(connector, {}, alice)).toEqual(
        signedExtrinsic("0xsigned-extrinsic")
      );
      expect(extension.signPayload).toHaveBeenCalledWith({
        ...signerPayload,
        withSignedTransaction: true,
      });

      extension.signPayload.mockResolvedValueOnce({
        id: 2,
        signature: "0xsignature",
        signedTransaction: new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x0a]),
      });
      expect(yield* sign(connector, {}, alice)).toEqual(
        signedExtrinsic("0xdeadbeef0a")
      );
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "fails to sign when the extension's signer cannot sign payloads",
    () =>
      Effect.gen(function* () {
        const { connector, injectedWeb3 } = yield* talisman();
        injectedWeb3.talisman = fakeExtension({ signer: {} }).injected;
        yield* Effect.promise(() => connector.connect());

        expect(yield* Effect.flip(sign(connector, {}, alice))).toMatchObject({
          _tag: "WalletSigningError",
          cause: { message: "signer missing", operation: "substrate-sign" },
        });
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});
