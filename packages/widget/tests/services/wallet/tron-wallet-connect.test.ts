import { describe, expect, it, vi } from "@effect/vitest";
import type { Connector } from "@wagmi/core";
import { Effect, Fiber, FiberSet, Queue } from "effect";

import { getTronConnectors } from "../../../src/services/wallet/internal/adapters/tron/tron-connector.ts";
import type { WalletConnectProtocol } from "../../../src/services/wallet/internal/platform/wallet-connect-protocol.ts";
import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import type { WalletTransactionResult } from "../../../src/services/wallet/wallet-transactions.ts";
import { signWithConnector } from "../../support/connector-signer.ts";
import {
  type FakeSignClient,
  makeFakeSignClient,
  makeTestWalletConnect,
  makeWalletConnectTestStore,
  walletConnectSession,
} from "../../support/wallet-connect.ts";

const mainnet = "tron:0x2b6653dc";
const address = "TJRabPrwbZy45sbavfcjinPJC18kjpRTv8";
const nileAddress = "TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL";
const uri = "wc:proposal-1@2?relay-protocol=irn&symKey=00";

const unsigned = {
  raw_data: {
    contract: [{ type: "TransferContract" }],
    expiration: 1,
    ref_block_bytes: "00",
    ref_block_hash: "00",
    timestamp: 1,
  },
  raw_data_hex: "00",
  txID: "tron-id",
  visible: false,
};
const signed = { ...unsigned, signature: ["signature"] };

const tronSession = (
  input: {
    readonly topic?: string;
    readonly accounts?: ReadonlyArray<string>;
    readonly sessionProperties?: Record<string, string>;
  } = {}
) => ({
  ...walletConnectSession({
    topic: input.topic ?? "tron-session",
    namespace: "tron",
    accounts: input.accounts ?? [`${mainnet}:${address}`],
    methods: ["tron_signTransaction", "tron_signMessage"],
  }),
  ...(input.sessionProperties && {
    sessionProperties: input.sessionProperties,
  }),
});

const solanaSession = walletConnectSession({
  topic: "solana-session",
  namespace: "solana",
  accounts: ["solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp:payer"],
});

type TronWcConnector = Connector & {
  connect: (input?: { isReconnecting?: boolean }) => Promise<{
    accounts: ReadonlyArray<string>;
    chainId: number;
  }>;
};

/** wagmi storage over a Map, exposing its values for assertions. */
type FakeStorage = Readonly<{
  values: Map<string, unknown>;
  getItem: (key: string) => Promise<unknown>;
  setItem: (key: string, value: unknown) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}>;

const makeStorage = (): FakeStorage => {
  const values = new Map<string, unknown>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: unknown) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
};

const makeConnector = Effect.fn("makeTronWcConnector")(function* ({
  protocol,
  storage = makeStorage(),
}: {
  readonly protocol: WalletConnectProtocol;
  readonly storage?: FakeStorage;
}) {
  const runWalletEffect = yield* FiberSet.makeRuntimePromise();
  const group = getTronConnectors({
    walletConnectProtocol: protocol,
    runWalletEffect,
    walletModal: yield* WalletModal,
  });
  const wallet = group.wallets
    .map((createWallet) => createWallet({} as never))
    .find((candidate) => candidate.id === "tronWc");
  if (!wallet) return yield* Effect.die("Tron WalletConnect wallet missing");
  const emitter = { emit: vi.fn() };
  const connector = wallet.createConnector({} as never)({
    emitter,
    storage,
  } as never) as unknown as TronWcConnector;
  return { connector, emitter, storage };
});

const makeFixture = Effect.fn("makeTronWcFixture")(function* (
  options: {
    readonly sessions?: ReadonlyArray<unknown>;
    readonly request?: FakeSignClient["state"]["respond"];
    readonly storage?: FakeStorage;
  } = {}
) {
  const walletConnect = yield* makeTestWalletConnect(
    makeFakeSignClient({ sessions: options.sessions, request: options.request })
  );
  const wagmi = yield* makeConnector({
    protocol: walletConnect.protocol,
    ...(options.storage === undefined ? {} : { storage: options.storage }),
  });
  return { ...walletConnect, ...wagmi };
});

const sign = (connector: TronWcConnector) =>
  signWithConnector(connector, {
    address,
    network: "tron",
    tx: JSON.stringify(unsigned),
  });

const readSigned = (result: WalletTransactionResult): unknown =>
  "signedTx" in result ? JSON.parse(result.signedTx) : result;

const connect = (connector: TronWcConnector) =>
  Effect.tryPromise(() => connector.connect());

describe("Tron WalletConnect connector", () => {
  it.live(
    "presents the proposal URI and resolves the approved mainnet account",
    () =>
      Effect.gen(function* () {
        const { connector, modal, signClient } = yield* makeFixture();
        const connecting = yield* connect(connector).pipe(
          Effect.forkScoped({ startImmediately: true })
        );
        expect(yield* Queue.take(modal.opened)).toBe(uri);
        expect(signClient.state.proposals).toEqual([
          {
            optionalNamespaces: {
              tron: {
                chains: [mainnet],
                methods: ["tron_signTransaction", "tron_signMessage"],
                events: ["accountsChanged"],
              },
            },
          },
        ]);
        signClient.approve(
          tronSession({
            accounts: [
              `tron:0xcd8690dc:${nileAddress}`,
              `${mainnet}:${address}`,
            ],
          })
        );

        expect(yield* Fiber.join(connecting)).toMatchObject({
          accounts: [address],
        });
        expect(yield* Effect.promise(() => connector.getAccounts())).toEqual([
          address,
        ]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "treats QR dismissal as a cancellation and resumes the same proposal on retry",
    () =>
      Effect.gen(function* () {
        const { connector, modal, signClient } = yield* makeFixture();
        const first = yield* connect(connector).pipe(
          Effect.forkScoped({ startImmediately: true })
        );
        expect(yield* Queue.take(modal.opened)).toBe(uri);
        yield* Effect.promise(() => modal.modal.close());
        expect(isWalletRejection(yield* Effect.flip(Fiber.join(first)))).toBe(
          true
        );

        const retry = yield* connect(connector).pipe(
          Effect.forkScoped({ startImmediately: true })
        );
        expect(yield* Queue.take(modal.opened)).toBe(uri);
        signClient.approve(tronSession());

        expect(yield* Fiber.join(retry)).toMatchObject({ accounts: [address] });
        expect(signClient.state.proposals).toHaveLength(1);
        expect(signClient.state.disconnects).toEqual([]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "keeps a session approved after disconnecting a pending connect out of the connector until the next connect",
    () =>
      Effect.gen(function* () {
        const { connector, modal, signClient } = yield* makeFixture();
        const abandoned = yield* connect(connector).pipe(
          Effect.forkScoped({ startImmediately: true })
        );
        expect(yield* Queue.take(modal.opened)).toBe(uri);

        yield* Effect.promise(() => connector.disconnect());
        yield* Effect.flip(Fiber.join(abandoned));
        signClient.approve(tronSession());
        // Let the late approval settle in the protocol.
        yield* Effect.sleep("20 millis");

        yield* Effect.flip(Effect.tryPromise(() => connector.getAccounts()));
        expect(signClient.state.disconnects).toEqual([]);
        expect(yield* connect(connector)).toMatchObject({
          accounts: [address],
        });
        expect(signClient.state.proposals).toHaveLength(1);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("shows no QR when the picker closed while the client loaded", () =>
    Effect.gen(function* () {
      const walletModal = yield* WalletModal;
      const loading = Promise.withResolvers<void>();
      const loaded = Promise.withResolvers<void>();
      const signClient = makeFakeSignClient();
      const { modal, protocol } = yield* makeTestWalletConnect(signClient, {
        // A session of an earlier visit, so the wallet looks for one first.
        store: yield* makeWalletConnectTestStore({ earlier: "tron" }),
        loadClient: Effect.promise(async () => {
          loading.resolve();
          await loaded.promise;
          return signClient.client;
        }),
      });
      const { connector } = yield* makeConnector({ protocol });
      yield* walletModal.openConnect;
      const connecting = yield* connect(connector).pipe(
        Effect.forkScoped({ startImmediately: true })
      );
      yield* Effect.promise(() => loading.promise);

      yield* walletModal.connectOpen.set(false);
      loaded.resolve();

      expect(
        isWalletRejection(yield* Effect.flip(Fiber.join(connecting)))
      ).toBe(true);
      expect(yield* Queue.size(modal.opened)).toBe(0);
    }).pipe(
      Effect.timeout("2 seconds"),
      Effect.scoped,
      Effect.provide(WalletModal.layer)
    )
  );

  it.live("restores an unexpired Tron session after reload without a QR", () =>
    Effect.gen(function* () {
      const { connector, signClient } = yield* makeFixture({
        sessions: [solanaSession, tronSession()],
      });

      expect(yield* Effect.promise(() => connector.isAuthorized())).toBe(true);
      expect(
        yield* Effect.promise(() => connector.connect({ isReconnecting: true }))
      ).toMatchObject({ accounts: [address] });
      expect(signClient.state.proposals).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("does not restore without a session on the Tron mainnet chain", () =>
    Effect.gen(function* () {
      const { connector, signClient } = yield* makeFixture({
        sessions: [
          solanaSession,
          tronSession({ accounts: [`tron:0xcd8690dc:${nileAddress}`] }),
        ],
      });

      expect(yield* Effect.promise(() => connector.isAuthorized())).toBe(false);
      yield* Effect.flip(
        Effect.tryPromise(() => connector.connect({ isReconnecting: true }))
      );
      expect(signClient.state.proposals).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("does not restore after the user disconnected", () =>
    Effect.gen(function* () {
      const storage = makeStorage();
      const session = tronSession();
      const before = yield* makeFixture({ sessions: [session], storage });
      yield* Effect.promise(() => before.connector.connect());
      yield* Effect.promise(() => before.connector.disconnect());
      expect(storage.values.get("tron.disconnected")).toBe(true);

      // A session the wallet still advertises must not override the choice.
      const after = yield* makeFixture({ sessions: [session], storage });
      expect(yield* Effect.promise(() => after.connector.isAuthorized())).toBe(
        false
      );
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("emits a wagmi disconnect when the wallet ends the session", () =>
    Effect.gen(function* () {
      const { connector, emitter, signClient } = yield* makeFixture({
        sessions: [tronSession()],
      });
      yield* Effect.promise(() => connector.connect({ isReconnecting: true }));

      signClient.end("tron-session");

      expect(emitter.emit).toHaveBeenCalledWith("disconnect");
      yield* Effect.flip(Effect.tryPromise(() => connector.getAccounts()));
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("signs with the nested transaction params and unwraps result", () =>
    Effect.gen(function* () {
      const { connector, signClient } = yield* makeFixture({
        sessions: [tronSession()],
        request: async () => ({ result: signed }),
      });
      yield* Effect.promise(() => connector.connect({ isReconnecting: true }));

      expect(readSigned(yield* sign(connector))).toEqual(signed);
      expect(signClient.state.requests).toEqual([
        {
          topic: "tron-session",
          chainId: mainnet,
          request: {
            method: "tron_signTransaction",
            params: { address, transaction: { transaction: unsigned } },
          },
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("keeps wallet fields the codec does not declare", () =>
    Effect.gen(function* () {
      const extended = {
        ...signed,
        ret: [{ contractRet: "SUCCESS" }],
        raw_data: { ...signed.raw_data, ref_block_num: 7 },
      };
      const { connector } = yield* makeFixture({
        sessions: [tronSession()],
        request: async () => ({ result: extended }),
      });
      yield* Effect.promise(() => connector.connect({ isReconnecting: true }));

      const result = yield* sign(connector);

      expect(readSigned(result)).toEqual(extended);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("signs with v1 params when the wallet declares them", () =>
    Effect.gen(function* () {
      const { connector, signClient } = yield* makeFixture({
        sessions: [
          tronSession({ sessionProperties: { tron_method_version: "v1" } }),
        ],
        request: async () => signed,
      });
      yield* Effect.promise(() => connector.connect({ isReconnecting: true }));

      const result = yield* sign(connector);

      expect(result).toMatchObject({ broadcasted: false });
      expect(readSigned(result)).toEqual(signed);
      expect(signClient.state.requests[0]?.request.params).toEqual({
        address,
        transaction: unsigned,
      });
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("surfaces a wallet rejection as a cancellation", () =>
    Effect.gen(function* () {
      const { connector } = yield* makeFixture({
        sessions: [tronSession()],
        request: async () => {
          throw { code: 4001, message: "User rejected" };
        },
      });
      yield* Effect.promise(() => connector.connect({ isReconnecting: true }));

      const error = yield* Effect.flip(sign(connector));

      expect(error._tag).toBe("WalletRequestCancelledError");
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("disconnects only its own session", () =>
    Effect.gen(function* () {
      const { connector, signClient } = yield* makeFixture({
        sessions: [solanaSession, tronSession()],
      });
      yield* Effect.promise(() => connector.connect({ isReconnecting: true }));

      yield* Effect.promise(() => connector.disconnect());

      expect(signClient.state.disconnects).toEqual(["tron-session"]);
      expect(signClient.state.sessions).toEqual([solanaSession]);
      yield* Effect.flip(Effect.tryPromise(() => connector.getAccounts()));
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});
