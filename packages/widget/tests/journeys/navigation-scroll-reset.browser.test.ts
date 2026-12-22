import { HttpResponse, http } from "msw";
import { page, userEvent } from "vitest/browser";

import { formatAddress } from "../../src/shared/lib/general.ts";
import {
  yieldApiValidatorFixture,
  yieldBalanceFixture,
} from "../fixtures/index.ts";
import { yieldApiRoute } from "../mocks/api-routes.ts";
import { settles } from "../support/list-rows.ts";
import { setup } from "./staking-flow/setup.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";
import { setup as positionSetup } from "./trust-incentive-apy/setup.ts";

describe("Navigation scroll reset", () => {
  it.for([
    { layout: "compact", disableAutoScrollToTop: false },
    { layout: "dashboard", disableAutoScrollToTop: false },
    { layout: "dashboard", disableAutoScrollToTop: true },
  ] as const)(
    "$layout: Back restores the position in Manage (host scroll disabled: $disableAutoScrollToTop)",
    async ({ layout, disableAutoScrollToTop }, { worker }) => {
      await page.viewport(1280, 520);
      const { account, customConnectors, yieldOp } = await setup(worker);
      const balances = Array.from({ length: 40 }, (_, index) =>
        yieldBalanceFixture({
          address: account,
          token: yieldOp.token,
          amount: String(index + 1),
          amountRaw: `${index + 1}000000000000000000`,
          amountUsd: String(index + 1),
          validator: yieldApiValidatorFixture({
            address: `0x${(index + 1).toString(16).padStart(40, "0")}`,
            name: `Validator ${index + 1}`,
          }),
        })
      );
      worker.use(
        http.post(yieldApiRoute("/v1/yields/balances"), () =>
          HttpResponse.json({
            items: [{ yieldId: yieldOp.id, balances }],
            errors: [],
          })
        )
      );
      const app = await mountWidget(
        { layout, disableAutoScrollToTop },
        { wallets: customConnectors }
      );
      await expect
        .element(app.getByText(formatAddress(account)).first())
        .toBeInTheDocument();
      const manage = app.getByRole("tab", { name: "Manage", exact: true });
      await manage.click();
      const list = app.getByRole("region", { name: "My positions" });
      // The largest value leads despite the opposite order in the response.
      await expect
        .poll(() => list.getByRole("link").first().query()?.textContent)
        .toContain("40 AVAX");
      const region = list.element();
      region.scrollTop = (region.scrollHeight - region.clientHeight) / 2;
      const row = list.getByRole("link", { name: /21 AVAX/ });
      await expect.element(row).toBeInTheDocument();
      row.element().scrollIntoView({ block: "center" });
      region.scrollTop += 9;
      await settles(region);
      window.scrollTo(0, 120);
      await expect.poll(() => window.scrollY).toBeGreaterThan(0);
      const rowOffset = () =>
        row.element().getBoundingClientRect().top -
        list.element().getBoundingClientRect().top;
      const before = rowOffset();
      const windowTop = window.scrollY;
      expect(region.scrollTop).toBeGreaterThan(0);
      await row.click();
      await expect.element(app.getByTestId("position-summary")).toBeVisible();
      if (disableAutoScrollToTop) {
        expect(window.scrollY).toBe(windowTop);
        window.scrollTo(0, 0);
      } else {
        await expect.poll(() => window.scrollY).toBe(0);
      }
      await app.getByRole("button", { name: "Back" }).click();
      await expect.element(row).toBeInTheDocument();
      await expect
        .poll(() => Math.abs(rowOffset() - before))
        .toBeLessThanOrEqual(1);
      await expect
        .poll(() => window.scrollY)
        .toBe(disableAutoScrollToTop ? 0 : windowTop);

      // A different tab does not reopen the position visit.
      await app.getByRole("tab", { name: "Activity", exact: true }).click();
      await expect.element(list).not.toBeInTheDocument();
      await manage.click();
      await expect
        .poll(() => list.getByRole("link").first().query()?.textContent)
        .toContain("40 AVAX");
      expect(list.element().scrollTop).toBe(0);
    }
  );

  it("Compact: Back from Review restores the window at the submitted form", async ({
    worker,
  }) => {
    await page.viewport(420, 400);
    const { account, customConnectors } = await setup(worker);
    const app = await mountWidget(
      { layout: "compact" },
      { wallets: customConnectors }
    );
    await expect
      .element(app.getByText(formatAddress(account)).first())
      .toBeInTheDocument();
    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");
    const stake = app
      .getByRole("button", { name: "Stake", exact: true })
      .last();
    await expect.element(stake).toBeEnabled();
    stake.element().scrollIntoView({ block: "center" });
    const windowTop = window.scrollY;
    expect(windowTop).toBeGreaterThan(0);
    await stake.click();
    await expect
      .element(app.getByRole("button", { name: "Confirm", exact: true }))
      .toBeInTheDocument();
    await expect.poll(() => window.scrollY).toBe(0);
    await app.getByRole("button", { name: "Back" }).click();
    await expect.element(app.getByTestId("number-input")).toHaveValue("0.1");
    await expect.poll(() => window.scrollY).toBe(windowTop);
  });

  // Journeys run under reduced motion, where one page replaces another at once.
  it("Compact: Back twice, from Review, restores the position, then Manage", async ({
    worker,
  }) => {
    await page.viewport(420, 400);
    const { customConnectors } = await positionSetup(worker, {
      editableAmounts: true,
    });
    const app = await mountWidget(
      { layout: "compact" },
      { wallets: customConnectors }
    );
    await app.getByRole("tab", { name: "Manage", exact: true }).click();
    const position = app.getByText("Trust USDA Earn").first();
    await expect.element(position).toBeVisible();
    window.scrollTo(0, 40);
    await expect.poll(() => window.scrollY).toBe(40);
    await position.click();
    await expect.element(app.getByTestId("position-summary")).toBeVisible();
    await expect.poll(() => window.scrollY).toBe(0);

    await userEvent.click(app.getByRole("textbox", { name: "Amount" }));
    await userEvent.keyboard("{Control>}a{/Control}{Backspace}1");
    const withdraw = app.getByRole("button", { name: "Withdraw" }).last();
    await expect.element(withdraw).toBeEnabled();
    withdraw.element().scrollIntoView({ block: "center" });
    const formTop = window.scrollY;
    expect(formTop).toBeGreaterThan(40);
    await withdraw.click();
    await expect
      .element(app.getByRole("button", { name: "Confirm", exact: true }))
      .toBeInTheDocument();
    await expect.poll(() => window.scrollY).toBe(0);

    const back = app.getByRole("button", { name: "Back", exact: true });
    await back.click();
    await expect.element(app.getByTestId("position-summary")).toBeVisible();
    await expect.poll(() => window.scrollY).toBe(formTop);
    await back.click();
    await expect.element(position).toBeVisible();
    await expect.poll(() => window.scrollY).toBe(40);
  });

  it("keeps the window in place while Dashboard opens Review beside the details", async ({
    worker,
  }) => {
    // Shorter than the Dashboard, so the window scrolls.
    await page.viewport(1280, 560);
    const { account, customConnectors } = await setup(worker);
    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: customConnectors }
    );
    await expect
      .element(app.getByText(formatAddress(account)).first())
      .toBeInTheDocument();
    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("0.1");

    window.scrollTo(0, document.documentElement.scrollHeight);
    await expect.poll(() => window.scrollY).toBeGreaterThan(0);
    const scrolledTo = window.scrollY;

    const movements: number[] = [];
    const record = () => movements.push(window.scrollY);
    window.addEventListener("scroll", record);
    try {
      await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
      await expect
        .element(app.getByRole("button", { exact: true, name: "Confirm" }))
        .toBeInTheDocument();
      expect(window.scrollY).toBe(scrolledTo);
      expect(movements.filter((y) => y !== scrolledTo)).toEqual([]);
    } finally {
      window.removeEventListener("scroll", record);
    }
  });
});
