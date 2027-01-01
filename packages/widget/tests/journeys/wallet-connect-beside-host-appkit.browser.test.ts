/**
 * WalletConnect on a page that runs an AppKit of its own. The page has one
 * `w3m-modal`, the host's, in which the Widget's AppKit shows nothing: the
 * wallet picker shows the pairing link to copy instead.
 */
import { page } from "vitest/browser";

import { mountWidget } from "./support/mount-widget.ts";
import { expect, it } from "./support/test-extend.ts";
import { serveWalletConnectOffline } from "./support/wallet-connect-relay.ts";

it("shows the pairing link in the picker when the host's AppKit has the modal", async ({
  worker,
}) => {
  serveWalletConnectOffline(worker);
  // As the host's AppKit does before the Widget's loads.
  customElements.define("w3m-modal", class extends HTMLElement {});
  document.body.append(document.createElement("w3m-modal"));

  const app = await mountWidget();
  await app.getByRole("button", { name: "Connect wallet" }).first().click();
  const picker = app.getByTestId("wallet-connect-dialog");
  const walletConnect = app.getByTestId("connect-wallet-evm-walletConnect");
  await walletConnect.click();

  const link = picker.getByTestId("wallet-connect-pairing-link");
  await expect.element(link, { timeout: 10_000 }).toBeVisible();
  expect(link.element().textContent).toMatch(/^wc:[0-9a-f]+@2\?/);
  await expect
    .element(picker.getByRole("button", { name: "Copy link" }))
    .toBeVisible();
  expect(page.getByTestId("w3m-modal-card").elements()).toHaveLength(0);

  // Going back ends the pairing and offers the wallets again.
  await picker.getByRole("button", { name: "Back" }).click();
  await expect.element(walletConnect).toBeVisible();
  await expect.element(link).not.toBeInTheDocument();
});
