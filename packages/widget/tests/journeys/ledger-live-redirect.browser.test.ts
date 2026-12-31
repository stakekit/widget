/**
 * Ledger Live's completion redirect (spec §7): in Ledger Live's dapp browser
 * on desktop (`?embed`, the Ledger Live wallet), Complete's button leaves for
 * Ledger Live's Earn dashboard (`ledgerlive://earn`) instead of finishing the
 * flow in the Widget.
 */
import { userEvent } from "vitest/browser";

import { formatAddress } from "../../src/shared/lib/general.ts";
import { setup } from "./staking-flow/setup.ts";
import { openInLedgerLiveDesktop } from "./support/ledger-live.ts";
import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

const transactionHash =
  "0x5c2e4ac81fa12b8e935e1cf5e39eda4594d75e82da0c9b44c6d85f20214452fb";

/** Stakes 0.1 AVAX through Review and Steps, up to Complete. */
const stakeToComplete = async (app: MountedWidget, account: string) => {
  await expect
    .element(app.getByText(formatAddress(account)).first())
    .toBeInTheDocument();

  await app.getByTestId("select-opportunity").click();
  await app
    .getByTestId("select-modal__container")
    .getByTestId(/^select-opportunity__item_avalanche-avax-liquid-staking/)
    .click();

  await userEvent.click(app.getByTestId("number-input"));
  await userEvent.keyboard("0.1");
  await expect.element(app.getByTestId("number-input")).toHaveValue("0.1");

  await userEvent.click(app.getByText("Stake").last());
  await userEvent.click(
    app.getByRole("button", { exact: true, name: "Confirm" })
  );

  await expect
    .element(
      app.getByRole("heading", { name: "Successfully staked 0.1 AVAX" }),
      {
        timeout: 10_000,
      }
    )
    .toBeInTheDocument();
};

describe("Ledger Live completion redirect", () => {
  it("leaves for Ledger Live's Earn dashboard from Complete on desktop", async ({
    worker,
  }) => {
    const { account } = await setup(worker);
    const ledgerLive = openInLedgerLiveDesktop({
      accounts: [
        {
          id: "avalanche-account",
          address: account,
          currency: "avalanche_c_chain",
          balance: "6367499123588739454",
        },
      ],
      transactionHash,
    });
    const app = await mountWidget();

    await stakeToComplete(app, account);
    // Ledger Live signed and broadcast the stake.
    expect(ledgerLive.requests.map((request) => request.method)).toContain(
      "transaction.signAndBroadcast"
    );
    expect(app.externalNavigations()).toEqual([]);

    await app
      .getByRole("button", { name: "Go to Earn dashboard", exact: true })
      .click();

    await expect
      .poll(() => app.externalNavigations())
      .toEqual(["ledgerlive://earn"]);
    // The flow does not finish inside the Widget.
    await expect
      .element(
        app.getByRole("heading", { name: "Successfully staked 0.1 AVAX" })
      )
      .toBeInTheDocument();
  });

  it("finishes in the Widget outside Ledger Live", async ({ worker }) => {
    const { account, customConnectors } = await setup(worker);
    const app = await mountWidget({}, { wallets: customConnectors });

    await stakeToComplete(app, account);
    await app.getByRole("button", { name: "Done", exact: true }).click();

    await expect
      .element(app.getByTestId("select-opportunity"))
      .toBeInTheDocument();
    expect(app.externalNavigations()).toEqual([]);
  });
});
