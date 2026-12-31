/**
 * Wallet SDK modals step the Widget's dialogs aside (spec §6): AppKit opened
 * from the Widget's wallet picker closes the picker while AppKit is open, and
 * closing AppKit brings the picker back. AppKit and WalletConnect are the
 * real SDKs, offline against a stand-in relay (`wallet-connect-relay.ts`).
 * So it does for the dialogs of the Tron Ledger SDK, over a fake device.
 */
import { HttpResponse, http } from "msw";
import { onTestFinished } from "vitest";
import { page } from "vitest/browser";

import { yieldApiRoute } from "../mocks/api-routes.ts";
import { plugInLedger } from "../support/ledger-device.ts";
import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";
import { serveWalletConnectOffline } from "./support/wallet-connect-relay.ts";

/** AppKit's modal renders in the page's `body`, outside the Widget. */
const appKitOpen = () =>
  document.querySelector("w3m-modal")?.classList.contains("open") ?? false;

/**
 * Opens AppKit from the Widget's wallet picker for a WalletConnect pairing,
 * closes it, and checks the picker steps aside meanwhile.
 */
const pairThroughAppKit = async (
  app: MountedWidget,
  relay: ReturnType<typeof serveWalletConnectOffline>
) => {
  await app.getByRole("button", { name: "Connect wallet" }).first().click();
  const picker = app.getByTestId("wallet-connect-dialog");
  await expect.element(picker).toBeVisible();
  const proposals = relay.relayMethods.filter(
    (method) => method === "wc_proposeSession"
  ).length;

  await app.getByTestId("connect-wallet-evm-walletConnect").click();

  // AppKit shows the pairing proposed to the relay.
  await expect.poll(appKitOpen, { timeout: 10_000 }).toBe(true);
  expect(
    relay.relayMethods.filter((method) => method === "wc_proposeSession")
  ).toHaveLength(proposals + 1);
  await expect.element(page.getByTestId("wui-qr-code")).toBeVisible();
  await expect.element(picker).not.toBeInTheDocument();

  await page.getByTestId("w3m-header-close").click();

  await expect.poll(appKitOpen).toBe(false);
  await expect.element(picker).toBeVisible();
};

describe("Wallet SDK modal", () => {
  // A Widget mounted after another is removed presents through the same
  // AppKit and WalletConnect provider: the page's (issue 34). One test, so
  // the page's clients reach the relay this test serves.
  it("closes the wallet picker while AppKit is open and reopens it after, across a remount", async ({
    worker,
  }) => {
    const relay = serveWalletConnectOffline(worker);
    const first = await mountWidget();
    await pairThroughAppKit(first, relay);
    await first.unmount();

    const second = await mountWidget();

    await pairThroughAppKit(second, relay);
  });

  it("closes the wallet picker while Tron Ledger's account picker is open and reopens it once cancelled", async ({
    worker,
  }) => {
    worker.use(
      http.get(yieldApiRoute("/v1/networks"), () =>
        HttpResponse.json([{ id: "ethereum" }, { id: "tron" }])
      )
    );
    const device = plugInLedger("TJRabPrwbZy45sbavfcjinPJC18kjpRTv8");
    onTestFinished(() => device.unplug());
    device.unlock();
    const app = await mountWidget();
    await app.getByRole("button", { name: "Connect wallet" }).first().click();
    const picker = app.getByTestId("wallet-connect-dialog");
    const ledger = app.getByTestId("connect-wallet-tron-tronLedger");

    await ledger.click();

    // A press reaches it only where the picker no longer takes the page's.
    await expect
      .element(page.getByTestId("select-account-list"), { timeout: 10_000 })
      .toBeVisible();
    await expect.element(picker).not.toBeInTheDocument();
    await page.getByTestId("btn-cancel").click();

    await expect.element(picker).toBeVisible();
    await expect.element(ledger).toBeVisible();
  });
});
