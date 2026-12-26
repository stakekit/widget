/**
 * The wallets a Host Profile offers (spec §7): Porto hosts list only Porto's
 * own wallet, and Finery hosts, like any host asking for
 * `institutionalWallets`, list institutional wallets first and the others
 * under "Other".
 */
import type { WidgetConfigChanges } from "./support/contract.ts";
import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

/** Opens the wallet picker and returns its list of wallets. */
const openWalletPicker = async (config: WidgetConfigChanges) => {
  const app = await mountWidget(config);
  await app.getByRole("button", { name: "Connect wallet" }).first().click();
  const list = app.getByTestId("wallet-connect-list");
  await expect.element(list).toBeVisible();
  return { app, list: list.element() };
};

/** A row's first shown text: the wallet's name, before any badge. */
const rowTitle = (row: Element) => {
  const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  const shown: Array<string> = [];
  while (texts.nextNode()) {
    const { currentNode } = texts;
    if (!currentNode.parentElement?.closest("[aria-hidden='true']"))
      shown.push(currentNode.textContent?.trim() ?? "");
  }
  return shown.find((text) => text !== "") ?? "";
};

/** The wallets a part of the picker lists, by name, in order. */
const walletNames = (part: Element) =>
  [...part.querySelectorAll("[data-testid^='connect-wallet-']")].map(rowTitle);

/** The picker's group titled `title`. */
const group = (app: MountedWidget, title: string) =>
  app
    .getByTestId("wallet-connect-list")
    .getByLabelText(title, { exact: true })
    .element();

describe("Host Profile wallet catalogues", () => {
  it("lists only Porto's wallet for a Porto host", async () => {
    const { list } = await openWalletPicker({ variant: "porto" });

    await expect.poll(() => walletNames(list)).toEqual(["Porto"]);
  });

  it("lists the regular wallets for other hosts", async () => {
    const { list } = await openWalletPicker({ variant: "default" });

    await expect
      .poll(() => walletNames(list))
      .toEqual(
        expect.arrayContaining(["MetaMask", "WalletConnect", "Coinbase Wallet"])
      );
    expect(walletNames(list)).not.toContain("Porto");
  });

  it.each([
    ["a Finery host", { variant: "finery" }],
    ["a host asking for institutional wallets", { institutionalWallets: true }],
  ] satisfies ReadonlyArray<readonly [string, WidgetConfigChanges]>)(
    "lists institutional wallets first for %s, and the others under Other",
    async (_host, config) => {
      const { app } = await openWalletPicker(config);

      await expect
        .poll(() => walletNames(group(app, "Primary")))
        .toEqual([
          "Fireblocks",
          "MPCVault",
          "Cactus Link",
          "Ledger",
          "Utila",
          "Finoa",
          "BitGo",
          "Safe",
        ]);
      expect(walletNames(group(app, "Other"))).toEqual([
        "MetaMask",
        "WalletConnect",
        "Coinbase Wallet",
      ]);
      // A browser extension the page does not have links to its install page.
      await expect
        .element(app.getByTestId("connect-wallet-evm-fireblocks"))
        .toHaveAttribute(
          "href",
          expect.stringContaining("chromewebstore.google.com")
        );
    }
  );
});
