/**
 * The Widget's dialogs step aside for the dialogs wallet SDKs draw in the
 * page, and for as long: the real Tron Ledger SDK over a fake device, and the
 * real Coinbase SDK in a browser that blocks its popup. The Mobile Wallet
 * Adapter's, which a page on `localhost` never shows, are in
 * `sdk-dialogs.isolated.test.ts`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";

import { createEvmWallets } from "../../../src/services/wallet/internal/adapters/evm/wallets.ts";
import { getTronConnectors } from "../../../src/services/wallet/internal/adapters/tron/tron-connector.ts";
import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import type { CreateWalletDescriptor } from "../../../src/services/wallet/wallet-descriptors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { plugInLedger } from "../../support/ledger-device.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";
import { makeFakeEvmProvider } from "../../support/wallet-connect-evm-provider.ts";
import { unusedWalletConnectProtocol } from "../../support/wallet-connect.ts";

const tronAddress = "TJRabPrwbZy45sbavfcjinPJC18kjpRTv8";

const inPage = (selector: string) =>
  document.querySelector<HTMLElement>(selector);

const appears = (selector: string) =>
  Effect.promise(() =>
    expect.poll(() => inPage(selector), { timeout: 5_000 }).not.toBeNull()
  );

const press = (selector: string) =>
  Effect.gen(function* () {
    yield* appears(selector);
    inPage(selector)?.click();
  });

/** Waits until the picker is out of the way, or back. */
const pickerBecomes = (walletModal: WalletModal["Service"], aside: boolean) =>
  Effect.promise(() =>
    expect
      .poll(() => runWalletEffect(walletModal.presentationOpen.current), {
        timeout: 5_000,
      })
      .toBe(aside)
  );

/** `wallet`, with the picker open to connect it from. */
const openPickerWith = Effect.fnUntraced(function* (
  makeWallet: (walletModal: WalletModal["Service"]) => CreateWalletDescriptor
) {
  const walletModal = yield* WalletModal;
  yield* walletModal.openConnect;
  const connector = makeWallet(walletModal)({
    appName: "Yield",
    projectId: "project-id",
  }).createConnector({} as never)({
    chains: [],
    emitter: { emit: () => {} },
    storage: null,
  } as never);
  return {
    walletModal,
    /** Connects; the accounts, or how it ended without any. */
    connect: () =>
      connector.connect().then(
        ({ accounts }): unknown => accounts,
        (error: unknown) => (isWalletRejection(error) ? "cancelled" : "failed")
      ),
    pickerAside: (aside: boolean) => pickerBecomes(walletModal, aside),
  };
});

const tronLedger = openPickerWith((walletModal) => {
  const wallet = getTronConnectors({
    runWalletEffect,
    walletConnectProtocol: unusedWalletConnectProtocol,
    walletModal,
  }).wallets.at(-1);
  if (!wallet) throw new Error("Tron Ledger wallet missing");
  return wallet;
});

const plugIn = Effect.acquireRelease(
  Effect.sync(() => plugInLedger(tronAddress)),
  (device) => Effect.sync(device.unplug)
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Tron Ledger's dialogs", () => {
  it.live("have the picker aside until the account is confirmed", () =>
    Effect.gen(function* () {
      const device = yield* plugIn;
      const { connect, pickerAside, walletModal } = yield* tronLedger;

      const connecting = connect();
      yield* appears('[data-testid="connecting-content"]');
      yield* pickerAside(true);

      device.unlock();
      yield* appears(".ledger-select-item");
      yield* press('[data-testid="btn-confirm"]');
      yield* appears('[data-testid="confirm-content"]');
      yield* pickerAside(true);

      device.approve();
      expect(yield* Effect.promise(() => connecting)).toEqual([tronAddress]);
      expect(yield* walletModal.presentationOpen.current).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("bring the picker back to connect again once cancelled", () =>
    Effect.gen(function* () {
      const device = yield* plugIn;
      device.unlock();
      device.approve();
      const { connect, pickerAside, walletModal } = yield* tronLedger;

      const cancelled = connect();
      yield* appears(".ledger-select-item");
      yield* pickerAside(true);
      yield* press('[data-testid="btn-cancel"]');
      expect(yield* Effect.promise(() => cancelled)).toBe("cancelled");
      expect(yield* walletModal.presentationOpen.current).toBe(false);
      // Stepping aside ended nothing: the same picker connects again.
      expect(yield* walletModal.connectOpen.current).toBe(true);

      const connecting = connect();
      yield* appears(".ledger-select-item");
      yield* press('[data-testid="btn-confirm"]');
      expect(yield* Effect.promise(() => connecting)).toEqual([tronAddress]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "leave the picker in view once closed, whatever else the page adds",
    () =>
      Effect.gen(function* () {
        const device = yield* plugIn;
        const { connect, pickerAside, walletModal } = yield* tronLedger;

        const connecting = connect();
        yield* appears('[data-testid="connecting-content"]');
        yield* pickerAside(true);
        // Its close button only hides it: the SDK still waits for the device.
        yield* press(".ledger-modal-close");
        yield* pickerAside(false);

        const hostDialog = document.createElement("div");
        hostDialog.setAttribute("role", "dialog");
        document.body.append(hostDialog);
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => hostDialog.remove())
        );
        yield* Effect.sleep("50 millis");
        expect(yield* walletModal.presentationOpen.current).toBe(false);

        device.unlock();
        yield* appears(".ledger-select-item");
        yield* pickerAside(true);
        yield* press('[data-testid="btn-cancel"]');
        expect(yield* Effect.promise(() => connecting)).toBe("cancelled");
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "give the picker back when it opens anew, and the next connect its account",
    () =>
      Effect.gen(function* () {
        const device = yield* plugIn;
        const { connect, pickerAside, walletModal } = yield* tronLedger;

        const abandoned = connect();
        yield* appears('[data-testid="connecting-content"]');
        yield* pickerAside(true);
        yield* walletModal.openConnect;
        yield* pickerAside(false);

        // The device still has the first request: the SDK would answer a
        // second one at once, without an account.
        const connecting = connect();
        device.unlock();
        yield* appears(".ledger-select-item");
        yield* pickerAside(true);
        device.approve();
        yield* press('[data-testid="btn-confirm"]');
        expect(yield* Effect.promise(() => connecting)).toEqual([tronAddress]);
        yield* Effect.promise(() => abandoned);
        expect(yield* walletModal.presentationOpen.current).toBe(false);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});

/** What Coinbase's popup tells the page that opened it. */
const coinbasePopupSays = (event: string) =>
  Effect.sync(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { event, id: event },
        origin: "https://keys.coinbase.com",
      })
    );
  }).pipe(Effect.andThen(Effect.sleep("10 millis")));

it.live("Coinbase's blocked popup has the picker aside for its Retry", () =>
  Effect.gen(function* () {
    const popup = {
      close: () => {},
      closed: false,
      focus: () => {},
      postMessage: () => {},
    };
    // The browser blocks it, until the user presses a button for it.
    vi.spyOn(window, "open")
      .mockReturnValueOnce(null)
      .mockReturnValue(popup as never);
    const { connect, pickerAside, walletModal } = yield* openPickerWith(
      (modal) =>
        createEvmWallets({
          runWalletEffect,
          walletConnectPresentation: {
            connect: ({ connection }) => connection.effect,
          },
          walletConnectProvider: async () =>
            makeFakeEvmProvider({ accounts: [] }),
          walletModal: modal,
        }).coinbaseWallet
    );

    const connecting = connect();
    yield* appears(".-cbwsdk-snackbar-instance");
    yield* pickerAside(true);
    yield* press(".-cbwsdk-snackbar-instance-menu-item");
    // The popup is a window of its own, which the picker does not cover.
    yield* pickerAside(false);

    yield* coinbasePopupSays("PopupLoaded");
    yield* coinbasePopupSays("PopupUnload");
    expect(yield* Effect.promise(() => connecting)).toBe("cancelled");
    expect(yield* walletModal.connectOpen.current).toBe(true);
  }).pipe(Effect.provide(WalletModal.layer))
);
