/**
 * A page that may not use storage, such as a sandboxed iframe without
 * `allow-same-origin`: the Widget keeps its state in memory for the page.
 */
import { afterEach, beforeEach } from "vitest";
import { page } from "vitest/browser";

import { blockPageStorage } from "../support/blocked-storage.ts";
import { mockWalletListFactory } from "./support/mock-connector.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { expect, it } from "./support/test-extend.ts";

const agreement = "I have read and agree to the Terms of Use";
const account = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";

// Restored before `mountWidget`'s own cleanup, which reads the storage.
let restoreStorage: () => void;
beforeEach(() => {
  restoreStorage = blockPageStorage();
});
afterEach(() => restoreStorage());

const mountUtila = () =>
  mountWidget(
    { variant: "utila" },
    { wallets: mockWalletListFactory({ accounts: [account] }) }
  );

it("connects a wallet and remembers the terms where the page's storage is blocked", async () => {
  const app = await mountUtila();

  await app.getByRole("checkbox", { name: agreement }).click();
  await app.getByRole("button", { name: "I accept" }).click();
  await expect.element(app.getByRole("dialog")).not.toBeInTheDocument();

  const wallet = app.getByRole("button", { name: "0xB6…B2F7", exact: true });
  await expect.element(wallet).toBeVisible();
  await wallet.click();
  await page.getByTestId("wallet-account-disconnect").click();
  await expect.element(wallet).not.toBeInTheDocument();
  await app.unmount();

  // The page still holds the answer when the Widget is mounted again.
  const again = await mountUtila();
  await again.openHelp("whatIsStakeKit");
  await expect
    .element(again.getByRole("heading", { name: "What is Yield.xyz?" }))
    .toBeVisible();
  await expect
    .element(again.getByRole("checkbox", { name: agreement }))
    .not.toBeInTheDocument();
});

it("offers the widget's own wallets where the page's storage is blocked", async () => {
  const app = await mountWidget();

  await app.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect
    .element(app.getByRole("dialog").getByText("MetaMask"))
    .toBeVisible();
});
