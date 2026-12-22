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
      if (layout === "compact") {
        // The page can enter before its lazy summary supplies a heading.
        const title = review.getByRole("heading", {
          name: "Stake",
          exact: true,
        });
        await expect.element(title).toBeVisible();
        await expect
          .poll(() => focusedElement()?.contains(title.element()))
          .toBe(true);
        expect(focusedElement()).not.toBe(document.body);

        // Back sits in the header and leaves with the page.
        app
          .getByRole("button", { name: "Back", exact: true })
          .element()
          .focus();
        await userEvent.keyboard("{Enter}");
        const amount = app.getByTestId("number-input");
        await expect.element(amount).toHaveValue("0.1");
        await expect
          .poll(() =>
            focusedElement()?.closest("[data-page]")?.contains(amount.element())
          )
          .toBe(true);

        await expect.element(stake).toBeEnabled();
        stake.element().focus();
        await userEvent.keyboard("{Enter}");
        const confirm = app.getByRole("button", {
          name: "Confirm",
          exact: true,
        });
        await expect.element(confirm).toBeEnabled();
        const announced = app
          .getByRole("status")
          .elements()
          .filter((status) => !review.element().contains(status));
        confirm.element().focus();
        await userEvent.keyboard("{Enter}");
        await expect
          .element(app.getByRole("heading", { name: /^Successfully staked/ }))
          .toHaveFocus();
        // The region that heard the flow start hears it end.
        expect(announced.map((status) => status.textContent)).toEqual([
          "Successfully staked 0.1 AVAX",
        ]);
        expect(announced.every((status) => status.isConnected)).toBe(true);
      } else {
        await expect
          .element(app.getByRole("heading", { name: /Review/ }))
          .toHaveFocus();
        const back = app.getByTestId("transaction-flow-back");
        back.element().focus();
        await userEvent.keyboard("{Enter}");
        const amount = app.getByTestId("number-input");
        await expect.element(amount).toHaveValue("0.1");
        await expect
          .poll(() => focusedElement()?.contains(amount.element()))
          .toBe(true);
        expect(
          focusedElement()?.contains(app.getByTestId("yield-facts").element())
        ).toBe(false);
      }
    });
  }
});
