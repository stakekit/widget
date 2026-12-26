import { HttpResponse, http } from "msw";
import { page, userEvent } from "vitest/browser";

import { formatAddress } from "../../../../src/shared/lib/general.ts";
import { yieldBalanceFixture } from "../../../fixtures/index.ts";
import { yieldApiRoute } from "../../../mocks/api-routes.ts";
import { setup } from "../../staking-flow/setup.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";

describe("Positions the API couldn't check", () => {
  it.for([
    { layout: "compact", width: 420 },
    { layout: "dashboard", width: 1280 },
  ] as const)(
    "$layout: names an unchecked yield, then keeps a position it can't check again",
    async ({ layout, width }, { worker }) => {
      await page.viewport(width, 900);
      const { account, customConnectors, yieldOp } = await setup(worker);
      const held = {
        yieldId: yieldOp.id,
        balances: [
          yieldBalanceFixture({
            address: account,
            token: yieldOp.token,
            amount: "3",
            amountRaw: "3000000000000000000",
            amountUsd: "120",
          }),
        ],
      };
      const failing = (yieldId: string) => ({
        yieldId,
        error: "Failed to fetch data from blockchain: RPC timeout",
      });
      const unseen = failing("avalanche-usdc-aave-lending");
      let answer: object = {
        items: [],
        errors: [failing(yieldOp.id), unseen],
      };
      worker.use(
        http.post(yieldApiRoute("/v1/yields/balances"), () =>
          HttpResponse.json(answer)
        ),
        // The host removed the yield: the list leaves it out, though it can
        // still be read by its ID.
        http.get(yieldApiRoute("/v1/yields"), ({ request }) =>
          new URL(request.url).searchParams.has("yieldIds")
            ? HttpResponse.json({ items: [], total: 0, offset: 0, limit: 100 })
            : undefined
        )
      );

      const app = await mountWidget({ layout }, { wallets: customConnectors });
      await expect
        .element(app.getByText(formatAddress(account)).first())
        .toBeInTheDocument();
      await app.getByRole("tab", { name: "Manage", exact: true }).click();

      const notice = app.getByTestId("positions-unchecked");
      const retry = app.getByRole("button", { name: "Try again" });
      await expect
        .element(notice)
        .toMatchTextContent(/We couldn't check 2 yields/);
      await expect
        .element(app.getByText("Excludes 2 yields we couldn't check."))
        .toBeInTheDocument();
      await expect
        .element(app.getByTestId("positions-empty"))
        .not.toBeInTheDocument();

      answer = { items: [held], errors: [unseen] };
      await retry.click();
      const row = app.getByRole("link", { name: /Benqi Staked AVAX/ });
      await expect.element(row).toMatchTextContent(/3 AVAX/);
      await expect
        .element(notice)
        .toMatchTextContent(/We couldn't check 1 yield/);

      answer = { items: [], errors: [failing(yieldOp.id), unseen] };
      await retry.click();
      await expect.element(row).toMatchTextContent(/Not up to date/);
      await expect.element(row).toMatchTextContent(/3 AVAX/);

      await row.click();
      const summary = app.getByTestId("position-summary");
      await expect.element(summary).toMatchTextContent(/\$120\.00/);
      const notUpToDate = app.getByTestId("position-not-up-to-date");
      await expect.element(notUpToDate).toBeInTheDocument();
      // The whole balance leaves in this yield's exit, so it needs a current one.
      const waiting = app.getByRole("button", {
        name: "Waiting for your balance",
      });
      await expect.element(waiting).toBeDisabled();

      answer = { items: [held], errors: [] };
      await retry.click();
      await expect.element(notUpToDate).not.toBeInTheDocument();
      await expect
        .element(app.getByRole("button", { name: "Unstake", exact: true }))
        .toBeEnabled();
      await expect.element(summary).toMatchTextContent(/\$120\.00/);
    }
  );

  it("lists a position whose yield can't be read, and names it once a retry can", async ({
    worker,
  }) => {
    const { account, customConnectors, yieldOp } = await setup(worker);
    const unavailable = () =>
      HttpResponse.json({ message: "Bad Request" }, { status: 400 });
    let listFails = true;
    let readFails = true;
    worker.use(
      http.post(yieldApiRoute("/v1/yields/balances"), () =>
        HttpResponse.json({
          items: [
            {
              yieldId: yieldOp.id,
              balances: [
                yieldBalanceFixture({
                  address: account,
                  token: yieldOp.token,
                  amount: "3",
                  amountRaw: "3000000000000000000",
                  amountUsd: "120",
                }),
              ],
            },
          ],
          errors: [],
        })
      ),
      http.get(yieldApiRoute("/v1/yields"), ({ request }) => {
        if (!new URL(request.url).searchParams.has("yieldIds")) return;
        return listFails
          ? unavailable()
          : HttpResponse.json({ items: [], total: 0, offset: 0, limit: 100 });
      }),
      http.get(yieldApiRoute("/v1/yields/avalanche-avax-liquid-staking"), () =>
        readFails ? unavailable() : undefined
      )
    );

    const app = await mountWidget(
      { layout: "compact" },
      { wallets: customConnectors }
    );
    await expect
      .element(app.getByText(formatAddress(account)).first())
      .toBeInTheDocument();
    await app.getByRole("tab", { name: "Manage", exact: true }).click();

    const row = app.getByRole("link", { name: /3 AVAX/ });
    const listError = app.getByTestId("positions-details-error");
    await expect.element(row).toMatchTextContent(/Details unavailable/);
    await expect.element(row).toMatchTextContent(/\$120\.00/);
    await expect.element(listError).toBeInTheDocument();

    // The list answers now, without the yield, and so does no read of it.
    listFails = false;
    const retry = app.getByRole("button", { name: "Try again" });
    await retry.click();
    await expect.element(listError).not.toBeInTheDocument();
    await expect.element(row).toMatchTextContent(/Details unavailable/);

    await row.click();
    // The failure also opens in the error dialog, over the page's own Retry.
    const dialog = app.getByRole("dialog");
    await expect.element(dialog).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    readFails = false;
    await app
      .getByTestId("position-details-load-failed")
      .getByRole("button", { name: "Try again" })
      .click();
    await expect
      .element(app.getByTestId("position-summary"))
      .toMatchTextContent(/\$120\.00/);
    await app.getByRole("button", { name: "Back" }).click();
    await expect.element(row).toMatchTextContent(/Benqi Staked AVAX/);
  });
});
