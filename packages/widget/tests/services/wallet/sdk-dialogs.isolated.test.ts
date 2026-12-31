/**
 * The Widget's dialogs step aside for the Mobile Wallet Adapter's, drawn by
 * its real SDK in a fake page: Chrome on Android asks for the permission to
 * reach the wallet app on the local network, which a page on `localhost`, as
 * the browser tests run on, never needs.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";
import { makeSolanaMobile, stubPage } from "../../support/signer-wallets.ts";

const permissionDialog = "mobile-wallet-adapter-loopback-permission-modal";
const goToAppDialog = "mobile-wallet-adapter-local-connection-modal";
const blockedDialog = "mobile-wallet-adapter-loopback-blocked-modal";
const spinner = "mobile-wallet-adapter-loading-spinner";

type SolanaMobileApp = Effect.Success<typeof makeSolanaMobile>["app"];

/** Waits until the SDK shows `dialog` and the picker is out of its way. */
const sdkShows = (
  app: SolanaMobileApp,
  walletModal: WalletModal["Service"],
  dialog: string
) =>
  Effect.promise(() =>
    expect
      .poll(async () => [
        app.shownDialog(),
        await runWalletEffect(walletModal.presentationOpen.current),
      ])
      .toEqual([dialog, true])
  );

const pickerReturns = (walletModal: WalletModal["Service"]) =>
  Effect.promise(() =>
    expect
      .poll(() => runWalletEffect(walletModal.presentationOpen.current))
      .toBe(false)
  );

/** The wallet app's connector, with the picker open to connect it from. */
const openPicker = Effect.gen(function* () {
  yield* stubPage;
  const walletModal = yield* WalletModal;
  yield* walletModal.openConnect;
  const { app, wallet } = yield* makeSolanaMobile;
  const connector = wallet.connector({
    emitter: { emit: () => {} },
    storage: null,
  } as never);
  return {
    app,
    walletModal,
    connect: () =>
      connector.connect().then(
        () => "connected",
        (error: unknown) => (isWalletRejection(error) ? "cancelled" : "failed")
      ),
    pickerAsideFor: (dialog: string) => sdkShows(app, walletModal, dialog),
    pickerBack: pickerReturns(walletModal),
  };
});

describe("The Mobile Wallet Adapter's dialogs", () => {
  it.live("have the picker aside from the permission to the approval", () =>
    Effect.gen(function* () {
      const { app, connect, pickerAsideFor, walletModal } = yield* openPicker;
      app.setLocalNetwork("prompt");
      const { approve, asked } = app.access.hold();

      const connecting = connect();
      yield* pickerAsideFor(permissionDialog);
      app.setLocalNetwork("granted");
      yield* pickerAsideFor(goToAppDialog);
      app.openApp();
      yield* Effect.promise(() => asked);
      yield* pickerAsideFor(spinner);

      approve();
      expect(yield* Effect.promise(() => connecting)).toBe("connected");
      expect(yield* walletModal.presentationOpen.current).toBe(false);
      expect(app.overlayObservers()).toBe(0);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("bring the picker back to connect again once closed", () =>
    Effect.gen(function* () {
      const { app, connect, pickerAsideFor, walletModal } = yield* openPicker;
      app.setLocalNetwork("prompt");

      const cancelled = connect();
      yield* pickerAsideFor(permissionDialog);
      app.dismissOverlay();
      expect(yield* Effect.promise(() => cancelled)).toBe("cancelled");
      expect(yield* walletModal.presentationOpen.current).toBe(false);
      expect(yield* walletModal.connectOpen.current).toBe(true);

      app.setLocalNetwork("granted");
      expect(yield* Effect.promise(connect)).toBe("connected");
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("stay in view while they explain why the connect failed", () =>
    Effect.gen(function* () {
      const { app, connect, pickerAsideFor, walletModal } = yield* openPicker;
      app.setLocalNetwork("denied");

      const failing = connect();
      yield* pickerAsideFor(blockedDialog);
      // The SDK has failed by now.
      yield* Effect.sleep("50 millis");
      yield* pickerAsideFor(blockedDialog);

      app.dismissOverlay();
      expect(yield* Effect.promise(() => failing)).toBe("failed");
      expect(yield* walletModal.presentationOpen.current).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("give the picker back once its opening ends", () =>
    Effect.gen(function* () {
      const { app, connect, pickerAsideFor, pickerBack, walletModal } =
        yield* openPicker;
      app.setLocalNetwork("denied");

      const failing = connect();
      yield* pickerAsideFor(blockedDialog);
      yield* walletModal.connectOpen.set(false);

      yield* pickerBack;
      expect(yield* Effect.promise(() => failing)).toBe("failed");
      expect(app.shownDialog()).toBe(blockedDialog);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});
