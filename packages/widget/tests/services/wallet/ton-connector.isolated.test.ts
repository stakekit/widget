import { describe, expect, it } from "@effect/vitest";
import { type Connector, createStorage } from "@wagmi/core";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, vi } from "vitest";

import { getTonConnectors } from "../../../src/services/wallet/internal/adapters/ton/ton-connector.ts";
import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import { WalletTestnetError } from "../../../src/services/wallet/wallet-errors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { signWithConnector } from "../../support/connector-signer.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";

type ModalState =
  | { readonly status: "opened"; readonly closeReason: null }
  | {
      readonly status: "closed";
      readonly closeReason: "action-cancelled" | "wallet-selected" | null;
    };

type FakeWallet = {
  readonly account: { readonly address: string; readonly chain: string };
};

/** A wallet on TON mainnet, whose network id is -239 (testnet's is -3). */
const tonWallet = (address: string, chain = "-239"): FakeWallet => ({
  account: { address, chain },
});

type SdkStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** Stands in for TonConnect's UI SDK, which renders its own modal. */
const tonConnect = vi.hoisted(() => {
  const statusListeners = new Set<(wallet: FakeWallet | null) => void>();
  const errorListeners = new Set<(error: Error) => void>();
  const modalListeners = new Set<(state: ModalState) => void>();
  const dialogs: {
    wallets: ModalState;
    /** Closes the dialog of the request in flight, if one is. */
    closeRequest: (() => void) | undefined;
  } = {
    wallets: { status: "closed", closeReason: null },
    closeRequest: undefined,
  };
  const emitModal = (state: ModalState) => {
    dialogs.wallets = state;
    for (const listener of modalListeners) listener(state);
  };
  return {
    /** Carries requests to the wallet's app. */
    bridge: {
      /** Whether TonConnect's UI has a wallet to pass requests on to. */
      connected: true,
      delivered: Promise.resolve(),
      /** Settles once the stored session is restored. */
      restored: Promise.resolve(),
    },
    dialogs,
    emitModal,
    /** The wallet refuses to connect. */
    emitError: (error: Error) => {
      for (const listener of errorListeners) listener(error);
    },
    errorListeners,
    emitStatus: (wallet: FakeWallet | null) => {
      for (const listener of statusListeners) listener(wallet);
    },
    openModal: vi.fn(async () => {
      emitModal({ status: "opened", closeReason: null });
    }),
    /** Ends the session, which the SDK reports as a status without a wallet. */
    disconnect: vi.fn(async () => {
      for (const listener of statusListeners) listener(null);
    }),
    /** Answers with an empty cell as the signed external message. */
    sendTransaction: vi.fn(async (_request: unknown) => ({
      boc: "te6cckEBAQEAAgAAAEysuc0=",
    })),
    reset: () => {
      dialogs.wallets = { status: "closed", closeReason: null };
      dialogs.closeRequest = undefined;
      errorListeners.clear();
      statusListeners.clear();
      modalListeners.clear();
    },
    statusListeners,
    modalListeners,
    /** The options of each TonConnectUI made. */
    uiOptions: [] as Array<{
      readonly connector: {
        readonly options: { storage: SdkStorage };
        readonly sendTransaction: (
          request: unknown,
          options: { readonly signal: AbortSignal }
        ) => Promise<unknown>;
      };
    }>,
  };
});

vi.mock("@tonconnect/ui", () => ({
  TonConnect: class {
    constructor(readonly options: unknown) {}
    restoreConnection() {
      return tonConnect.bridge.restored;
    }
    /** An aborted request no longer reaches the wallet. */
    async sendTransaction(
      request: unknown,
      options?: { readonly signal?: AbortSignal }
    ) {
      await tonConnect.bridge.delivered;
      if (options?.signal?.aborted) throw new Error("Request was aborted");
      return tonConnect.sendTransaction(request);
    }
  },
  TonConnectUI: class {
    constructor(readonly options: (typeof tonConnect.uiOptions)[number]) {
      tonConnect.uiOptions.push(options);
    }
    get modalState() {
      return tonConnect.dialogs.wallets;
    }
    readonly openModal = tonConnect.openModal;
    /** As the SDK does, closing its request dialog ends the UI's wait. */
    sendTransaction(request: unknown) {
      return new Promise((resolve, reject) => {
        if (!tonConnect.bridge.connected) {
          reject(new Error("Connect wallet to send a transaction."));
          return;
        }
        const abort = new AbortController();
        tonConnect.dialogs.closeRequest = () => {
          abort.abort();
          reject(new Error("Transaction was not sent"));
        };
        this.options.connector
          .sendTransaction(request, { signal: abort.signal })
          .then(resolve, reject);
      });
    }
    onStatusChange(
      listener: (wallet: FakeWallet | null) => void,
      onError?: (error: Error) => void
    ) {
      tonConnect.statusListeners.add(listener);
      if (onError) tonConnect.errorListeners.add(onError);
      return () => {
        tonConnect.statusListeners.delete(listener);
        if (onError) tonConnect.errorListeners.delete(onError);
      };
    }
    onModalStateChange(listener: (state: ModalState) => void) {
      tonConnect.modalListeners.add(listener);
      return () => tonConnect.modalListeners.delete(listener);
    }
    readonly disconnect = tonConnect.disconnect;
  },
  toUserFriendlyAddress: (address: string) => `friendly:${address}`,
}));

type TonConnector = Connector & {
  connect: () => Promise<{ accounts: ReadonlyArray<string> }>;
};

/** An internal transfer of 123 nanotons to the zero address, commented "Deposit". */
const tonInternalMessage =
  "te6cckEBAQEAPgAAeGIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAL2AAAAAAAAAAAAAAAAAAAAAAARGVwb3NpdD094WI=";
/** An inbound external message to the zero address. */
const tonExternalMessage =
  "te6cckEBAQEAJQAARYgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEuN2rAw==";

const sign = (connector: TonConnector, message: string) =>
  signWithConnector(connector, {
    address: "friendly:ton-address",
    network: "ton",
    tx: JSON.stringify({ seqno: 0, message }),
  });

const makeConnector = Effect.gen(function* () {
  tonConnect.reset();
  tonConnect.openModal.mockClear();
  tonConnect.sendTransaction.mockClear();
  tonConnect.disconnect.mockClear();
  const walletModal = yield* WalletModal;
  const wallet = getTonConnectors({
    runWalletEffect,
    tonConnectManifestUrl: undefined,
    walletModal,
  }).wallets[0];
  if (!wallet) throw new Error("TonConnect wallet missing");
  const connector = wallet({} as never).createConnector({} as never)({
    emitter: { emit: vi.fn() },
    storage: { getItem: vi.fn(), removeItem: vi.fn(), setItem: vi.fn() },
  } as never) as unknown as TonConnector;
  return { connector, walletModal };
});

const presentationOpen = (walletModal: WalletModal["Service"]) =>
  runWalletEffect(walletModal.presentationOpen.current);

/** A page the user leaves for another tab or app, and returns to. */
const stubPageVisibility = () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", page);
  return (hidden: boolean) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event("visibilitychange"));
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TonConnect connector", () => {
  it.effect(
    "keeps TonConnect's session under the widget's storage key, apart from a host's TonConnect",
    () =>
      Effect.gen(function* () {
        const page = new Map<string, string>();
        const storage = createStorage({
          key: "sk-widget@1//wagmi",
          storage: {
            getItem: (key) => page.get(key) ?? null,
            removeItem: (key) => {
              page.delete(key);
            },
            setItem: (key, value) => {
              page.set(key, value);
            },
          },
        });
        const wallet = getTonConnectors({
          runWalletEffect,
          tonConnectManifestUrl: undefined,
          walletModal: yield* WalletModal,
        }).wallets[0];
        if (!wallet) throw new Error("TonConnect wallet missing");
        wallet({} as never).createConnector({} as never)({
          emitter: { emit: vi.fn() },
          storage,
        } as never);
        const sdkStorage =
          tonConnect.uiOptions.at(-1)?.connector.options.storage;
        if (!sdkStorage)
          throw new Error("TonConnect has no storage of its own");

        yield* Effect.promise(() =>
          sdkStorage.setItem("ton-connect-storage_bridge-connection", "{}")
        );
        expect([...page.keys()]).toEqual([
          "sk-widget@1//wagmi.tonconnect:ton-connect-storage_bridge-connection",
        ]);
        expect(
          yield* Effect.promise(() =>
            sdkStorage.getItem("ton-connect-storage_bridge-connection")
          )
        ).toBe("{}");
        yield* Effect.promise(() =>
          sdkStorage.removeItem("ton-connect-storage_bridge-connection")
        );
        expect(page.size).toBe(0);
      }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect(
    "suspends the picker while TonConnect's modal is open and restores it when the modal closes without a wallet",
    () =>
      Effect.gen(function* () {
        const { connector, walletModal } = yield* makeConnector;

        const settled = connector.connect().then(
          () => "connected",
          (error: unknown) =>
            isWalletRejection(error) ? "cancelled" : "failed"
        );
        yield* Effect.promise(() =>
          expect.poll(() => presentationOpen(walletModal)).toBe(true)
        );
        expect(tonConnect.openModal).toHaveBeenCalledOnce();

        tonConnect.emitModal({
          status: "closed",
          closeReason: "action-cancelled",
        });
        expect(yield* Effect.promise(() => settled)).toBe("cancelled");
        yield* Effect.promise(() =>
          expect.poll(() => presentationOpen(walletModal)).toBe(false)
        );
      }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect(
    "keeps the picker suspended until the selected wallet's connection settles",
    () =>
      Effect.gen(function* () {
        const { connector, walletModal } = yield* makeConnector;

        const connecting = connector.connect();
        yield* Effect.promise(() =>
          expect.poll(() => presentationOpen(walletModal)).toBe(true)
        );

        tonConnect.emitStatus(tonWallet("ton-address"));
        tonConnect.emitModal({
          status: "closed",
          closeReason: "wallet-selected",
        });
        const result = yield* Effect.promise(() => connecting);
        expect(result.accounts).toEqual(["friendly:ton-address"]);
        expect(yield* walletModal.presentationOpen.current).toBe(false);
      }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect(
    "restores the picker when TonConnect's modal closes outside a connection",
    () =>
      Effect.gen(function* () {
        const { connector, walletModal } = yield* makeConnector;
        tonConnect.emitStatus(tonWallet("ton-address"));
        yield* Effect.promise(() => connector.connect());
        expect(tonConnect.openModal).not.toHaveBeenCalled();

        tonConnect.emitModal({ status: "opened", closeReason: null });
        yield* Effect.promise(() =>
          expect.poll(() => presentationOpen(walletModal)).toBe(true)
        );
        tonConnect.emitModal({
          status: "closed",
          closeReason: "action-cancelled",
        });
        yield* Effect.promise(() =>
          expect.poll(() => presentationOpen(walletModal)).toBe(false)
        );
      }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect(
    "leaves a suspension it did not start when TonConnect's modal closes",
    () =>
      Effect.gen(function* () {
        const { walletModal } = yield* makeConnector;
        yield* walletModal.presentationOpen.hold;

        tonConnect.emitModal({
          status: "closed",
          closeReason: "action-cancelled",
        });
        yield* Effect.yieldNow;

        expect(yield* walletModal.presentationOpen.current).toBe(true);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.effect(
    "sends a TON message as its raw transfer and returns the signed message hash",
    () =>
      Effect.gen(function* () {
        const { connector } = yield* makeConnector;
        tonConnect.emitStatus(tonWallet("ton-address"));

        const result = yield* sign(connector, tonInternalMessage);

        expect(result).toEqual({
          broadcasted: true,
          signedTx:
            "96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7",
        });
        expect(tonConnect.sendTransaction).toHaveBeenCalledOnce();
        expect(tonConnect.sendTransaction.mock.calls[0]?.[0]).toMatchObject({
          messages: [
            {
              address: "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c",
              amount: "123",
              payload: "te6cckEBAQEADQAAFgAAAABEZXBvc2l0CC6i0Q==",
            },
          ],
        });
      }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect("asks for mainnet, the sender and an answer in five minutes", () =>
    Effect.gen(function* () {
      const { connector } = yield* makeConnector;
      tonConnect.emitStatus(tonWallet("ton-address"));
      yield* TestClock.setTime(1_800_000_000_900);

      yield* sign(connector, tonInternalMessage);

      expect(tonConnect.sendTransaction.mock.calls[0]?.[0]).toMatchObject({
        from: "ton-address",
        network: "-239",
        // Epoch seconds.
        validUntil: 1_800_000_300,
      });
    }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect(
    "keeps a request whose dialog the user closed until the wallet answers",
    () =>
      Effect.gen(function* () {
        const { connector } = yield* makeConnector;
        tonConnect.emitStatus(tonWallet("ton-address"));
        const answer = Promise.withResolvers<{ boc: string }>();
        tonConnect.sendTransaction.mockReturnValueOnce(answer.promise);
        const delivery = Promise.withResolvers<void>();
        tonConnect.bridge.delivered = delivery.promise;

        const signing = yield* sign(connector, tonInternalMessage).pipe(
          Effect.forkScoped({ startImmediately: true })
        );
        yield* Effect.promise(() =>
          vi.waitFor(() =>
            expect(tonConnect.dialogs.closeRequest).toBeDefined()
          )
        );
        tonConnect.dialogs.closeRequest?.();
        delivery.resolve();
        yield* Effect.promise(() =>
          vi.waitFor(() =>
            expect(tonConnect.sendTransaction).toHaveBeenCalledOnce()
          )
        );
        answer.resolve({ boc: "te6cckEBAQEAAgAAAEysuc0=" });

        expect(yield* Fiber.join(signing)).toMatchObject({
          broadcasted: true,
          signedTx:
            "96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7",
        });
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.effect(
    "cannot say whether the wallet sent a request it never answered",
    () =>
      Effect.gen(function* () {
        const { connector } = yield* makeConnector;
        tonConnect.emitStatus(tonWallet("ton-address"));
        tonConnect.sendTransaction.mockReturnValueOnce(
          Promise.withResolvers<never>().promise
        );

        const signing = yield* Effect.flip(
          sign(connector, tonInternalMessage)
        ).pipe(Effect.forkScoped({ startImmediately: true }));
        // The wallet can send for five minutes; its answer then takes a while.
        yield* TestClock.adjust("5 minutes");
        yield* TestClock.adjust("29 seconds");
        expect(signing.pollUnsafe()).toBeUndefined();

        yield* TestClock.adjust("1 second");
        expect(signing.pollUnsafe()).toBeDefined();
        expect(yield* Fiber.join(signing)).toMatchObject({
          _tag: "WalletOutcomeUnknownError",
          cause: { operation: "ton-send-transaction" },
        });
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.effect("returns the hash when the page was hidden past the deadline", () =>
    Effect.gen(function* () {
      const { connector } = yield* makeConnector;
      tonConnect.emitStatus(tonWallet("ton-address"));
      const answer = Promise.withResolvers<{ boc: string }>();
      tonConnect.sendTransaction.mockReturnValueOnce(answer.promise);
      const setHidden = stubPageVisibility();

      const signing = yield* sign(connector, tonInternalMessage).pipe(
        Effect.forkScoped({ startImmediately: true })
      );
      yield* TestClock.adjust("1 second");
      setHidden(true);
      yield* TestClock.adjust("1 hour");
      setHidden(false);
      // A short look at the page ends no wait either.
      yield* TestClock.adjust("20 seconds");
      setHidden(true);
      yield* TestClock.adjust("20 seconds");
      setHidden(false);
      yield* TestClock.adjust("20 seconds");
      expect(signing.pollUnsafe()).toBeUndefined();
      answer.resolve({ boc: "te6cckEBAQEAAgAAAEysuc0=" });

      expect(yield* Fiber.join(signing)).toMatchObject({ broadcasted: true });
      expect(tonConnect.sendTransaction).toHaveBeenCalledOnce();
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.effect("cannot say what became of a request answered unreadably", () =>
    Effect.gen(function* () {
      const { connector } = yield* makeConnector;
      tonConnect.emitStatus(tonWallet("ton-address"));
      tonConnect.sendTransaction.mockResolvedValueOnce({ boc: "unreadable" });

      expect(
        yield* Effect.flip(sign(connector, tonInternalMessage))
      ).toMatchObject({
        _tag: "WalletOutcomeUnknownError",
        cause: { operation: "ton-transaction-hash" },
      });
    }).pipe(Effect.provide(WalletModal.layer))
  );

  it.live(
    "ends a connect the wallet's own browser declines without a dialog",
    () =>
      Effect.gen(function* () {
        const { connector } = yield* makeConnector;
        // Such a wallet is asked at once and may answer before `openModal` does.
        tonConnect.openModal.mockImplementationOnce(async () => {
          tonConnect.emitError(
            Object.assign(new Error("User rejects the action"), {
              name: "UserRejectsError",
            })
          );
        });

        const settled = connector.connect().then(
          () => "connected",
          (error: unknown) =>
            isWalletRejection(error) ? "cancelled" : "failed"
        );

        expect(
          yield* Effect.promise(() => settled).pipe(Effect.timeout("1 second"))
        ).toBe("cancelled");
      }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect("leaves a refusal TonConnect's dialog shows to the dialog", () =>
    Effect.gen(function* () {
      const { connector } = yield* makeConnector;
      const connecting = connector.connect();
      yield* Effect.promise(() =>
        expect.poll(() => tonConnect.openModal.mock.calls.length).toBe(1)
      );

      tonConnect.emitError(new Error("Wallet refused"));
      tonConnect.emitStatus(tonWallet("ton-address"));

      const result = yield* Effect.promise(() => connecting);
      expect(result.accounts).toEqual(["friendly:ton-address"]);
    }).pipe(Effect.provide(WalletModal.layer))
  );

  it.live("answers for a stored session only once it is restored", () =>
    Effect.gen(function* () {
      const restored = Promise.withResolvers<void>();
      tonConnect.bridge.restored = restored.promise;
      const { connector } = yield* makeConnector;

      const authorized = connector.isAuthorized();
      yield* Effect.sleep("10 millis");
      tonConnect.emitStatus(tonWallet("ton-address"));
      restored.resolve();

      expect(yield* Effect.promise(() => authorized)).toBe(true);
    }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect.each<[string, () => void]>([
    [
      "TonConnect's UI has no wallet",
      () => {
        tonConnect.bridge.connected = false;
      },
    ],
    [
      "TonConnect has no session",
      () => {
        tonConnect.sendTransaction.mockRejectedValueOnce(
          new Error(
            "[TON_CONNECT_SDK_ERROR] TonConnectError\nTrying to send bridge request without session"
          )
        );
      },
    ],
  ])("can be asked again when %s to send the request to", ([, refuse]) =>
    Effect.gen(function* () {
      const { connector } = yield* makeConnector;
      tonConnect.emitStatus(tonWallet("ton-address"));
      refuse();

      expect(
        yield* Effect.flip(sign(connector, tonInternalMessage))
      ).toMatchObject({ _tag: "WalletBroadcastError" });
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          tonConnect.bridge.connected = true;
        })
      ),
      Effect.provide(WalletModal.layer)
    )
  );

  it.effect("refuses a testnet wallet and asks for another one next", () =>
    Effect.gen(function* () {
      const { connector } = yield* makeConnector;
      tonConnect.emitStatus(tonWallet("ton-address", "-3"));

      expect(yield* Effect.promise(() => connector.isAuthorized())).toBe(false);
      const refused = yield* Effect.promise(() =>
        connector.connect().then(
          () => undefined,
          (cause: unknown) => cause
        )
      );

      expect(refused).toBeInstanceOf(WalletTestnetError);
      expect(tonConnect.disconnect).toHaveBeenCalledOnce();

      const connecting = connector.connect();
      yield* Effect.promise(() =>
        expect.poll(() => tonConnect.openModal.mock.calls.length).toBe(1)
      );
      tonConnect.emitStatus(tonWallet("mainnet-address"));
      const result = yield* Effect.promise(() => connecting);
      expect(result.accounts).toEqual(["friendly:mainnet-address"]);
    }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect("sends nothing for an account the wallet left", () =>
    Effect.gen(function* () {
      const { connector } = yield* makeConnector;
      tonConnect.emitStatus(tonWallet("ton-address"));
      tonConnect.emitStatus(tonWallet("other-address"));

      expect(
        yield* Effect.flip(sign(connector, tonInternalMessage))
      ).toMatchObject({
        _tag: "WalletOwnerMismatchError",
        reason: "account-changed",
      });
      expect(tonConnect.sendTransaction).not.toHaveBeenCalled();
    }).pipe(Effect.provide(WalletModal.layer))
  );

  it.effect(
    "fails a TON message that is not an internal transfer before sending it",
    () =>
      Effect.gen(function* () {
        const { connector } = yield* makeConnector;
        tonConnect.emitStatus(tonWallet("ton-address"));

        const failure = yield* Effect.flip(sign(connector, tonExternalMessage));

        expect(failure).toMatchObject({
          _tag: "WalletBroadcastError",
          cause: { operation: "ton-decode-message" },
        });
        expect(tonConnect.sendTransaction).not.toHaveBeenCalled();
      }).pipe(Effect.provide(WalletModal.layer))
  );
});
