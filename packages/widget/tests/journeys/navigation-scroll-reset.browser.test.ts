import { page, userEvent } from "vitest/browser";

import { formatAddress } from "../../src/shared/lib/general.ts";
import { setup } from "./staking-flow/setup.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

describe("Navigation scroll reset", () => {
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
