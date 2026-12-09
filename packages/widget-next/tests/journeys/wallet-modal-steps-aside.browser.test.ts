/**
 * Wallet SDK modals step the Widget's dialogs aside (spec §6): AppKit opened
 * from the Widget's wallet picker closes the picker while AppKit is open, and
 * closing AppKit brings the picker back. AppKit and WalletConnect are the
 * real SDKs, offline against a stand-in relay (`wallet-connect-relay.ts`).
 */
import { page } from "vitest/browser";

import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";
import { serveWalletConnectOffline } from "./support/wallet-connect-relay.ts";

/** AppKit's modal renders in the page's `body`, outside the Widget. */
const appKitOpen = () =>
  document.querySelector("w3m-modal")?.classList.contains("open") ?? false;

describe("Wallet SDK modal", () => {
  it("closes the wallet picker while AppKit is open and reopens it after", async ({
    worker,
  }) => {
    const relay = serveWalletConnectOffline(worker);
    const app = await mountWidget();

    await app.getByRole("button", { name: "Connect wallet" }).first().click();
    const picker = app.getByTestId("wallet-connect-dialog");
    await expect.element(picker).toBeVisible();

    await app.getByTestId("connect-wallet-evm-walletConnect").click();

    // AppKit shows the pairing proposed to the relay.
    await expect.poll(appKitOpen, { timeout: 10_000 }).toBe(true);
    expect(relay.relayMethods).toContain("wc_proposeSession");
    await expect.element(page.getByTestId("wui-qr-code")).toBeVisible();
    await expect.element(picker).not.toBeInTheDocument();

    await page.getByTestId("w3m-header-close").click();

    await expect.poll(appKitOpen).toBe(false);
    await expect.element(picker).toBeVisible();
  });
});
