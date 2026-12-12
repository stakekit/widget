import { userEvent } from "vitest/browser";

import { setup } from "./staking-flow/setup.ts";
import { focusedElement } from "./support/focus.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

describe("Keyboard navigation", () => {
  for (const layout of ["compact", "dashboard"] as const) {
    it(`${layout}: closing the picker returns to Earn, then Stake moves focus into Review`, async ({
      worker,
    }) => {
      const { customConnectors } = await setup(worker);
      const app = await mountWidget({ layout }, { wallets: customConnectors });
      const trigger = app.getByTestId("select-token");
      await expect.element(trigger).toBeVisible();
      trigger.element().focus();
      await userEvent.keyboard("{Enter}");
      await expect
        .element(app.getByTestId("select-modal__search-input"))
        .toHaveFocus();
      await userEvent.keyboard("{Escape}");
      await expect.element(trigger).toHaveFocus();

      await userEvent.click(app.getByTestId("number-input"));
      await userEvent.keyboard("0.1");
      const stake = app
        .getByRole("button", { name: "Stake", exact: true })
        .last();
      await expect.element(stake).toBeEnabled();
      stake.element().focus();
      await userEvent.keyboard("{Enter}");
      const review = app.getByTestId("yield-review");
      await expect.element(review).toBeInTheDocument();
      const destination = review.element().closest("[data-page]");
      await expect
        .poll(() => destination?.contains(focusedElement()))
        .toBe(true);
      if (layout === "dashboard") {
        expect(focusedElement()?.textContent).toMatch(/Review/);
        const back = app.getByTestId("transaction-flow-back");
        back.element().focus();
        await userEvent.keyboard("{Enter}");
        const amount = app.getByTestId("number-input");
        await expect.element(amount).toHaveValue("0.1");
        const entry = amount.element().closest("[data-page]");
        await expect.poll(() => entry?.contains(focusedElement())).toBe(true);
      }
    });
  }
});
