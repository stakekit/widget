import { HttpResponse, http } from "msw";
import { userEvent } from "vitest/browser";

import { yieldApiRoute } from "../../../mocks/api-routes.ts";
import { setup as setupClaim } from "../../deep-links-flow/setup.ts";
import { enableAnimations, mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";
import { setup } from "../../trust-incentive-apy/setup.ts";

/** More than the position, and the wallet, hold. */
const moreThanHeld = "2000000";

describe("Position details actions", () => {
  it("opens Claim review when the reward token and provider share a name", async ({
    worker,
  }) => {
    const { account, avaxLiquidStaking, customConnectors, setUrl } =
      await setupClaim(worker);
    setUrl({ accountId: account, yieldId: avaxLiquidStaking.id });
    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: customConnectors }
    );

    await app.getByRole("tab", { name: "Manage" }).click();
    await app.getByText("AVAX Liquid Staking").first().click();
    const claim = app.getByRole("button", { name: "Claim", exact: true });
    await claim.click();

    const review = app.getByTestId("yield-review");
    await expect.element(review.getByText(/QI/)).toBeVisible();
    await expect.element(review.getByText(/Benqi/)).toBeVisible();
    await expect
      .element(review.getByRole("button", { name: "Confirm", exact: true }))
      .toBeEnabled();
    await expect.element(app.getByTestId("position-summary")).toBeVisible();
    await app.getByRole("button", { name: "Back" }).click();
    await expect.element(claim).toBeVisible();
    await app.unmount();
  });

  it("says that a refused action may be restricted in the user's region, without a retry", async ({
    worker,
  }) => {
    const { account, avaxLiquidStaking, customConnectors, setUrl } =
      await setupClaim(worker);
    // As the Yield API's geolocation guard answers.
    worker.use(
      http.post(yieldApiRoute("/v1/actions/manage"), () =>
        HttpResponse.json(
          {
            statusCode: 403,
            timestamp: "2026-01-01T00:00:00.000Z",
            path: "/v1/actions/manage",
            message: "Access denied from US (US-CA)",
          },
          { status: 403 }
        )
      )
    );
    setUrl({ accountId: account, yieldId: avaxLiquidStaking.id });
    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: customConnectors }
    );
    await app.getByRole("tab", { name: "Manage" }).click();
    await app.getByText("AVAX Liquid Staking").first().click();
    await app.getByRole("button", { name: "Claim", exact: true }).click();

    const notice = app.getByRole("dialog", { name: "This isn't available" });
    await expect
      .element(notice.getByText("It may be restricted in your region."))
      .toBeVisible();
    expect(
      notice.getByRole("button", { name: "Try again" }).query()
    ).toBeNull();
    await notice.getByRole("button", { name: "Got it" }).click();

    const review = app.getByTestId("yield-review");
    await expect
      .element(
        review.getByText(
          "This isn't available. It may be restricted in your region."
        )
      )
      .toBeVisible();
    await expect
      .element(review.getByRole("button", { name: "Confirm", exact: true }))
      .toBeDisabled();
    expect(app.getByRole("button", { name: "Try again" }).query()).toBeNull();
    expect(app.getByText("Access denied", { exact: false }).query()).toBeNull();
    await app.unmount();
  });

  it("opens on the exit and switches to entering further without changing the URL", async ({
    worker,
  }) => {
    const { account, customConnectors, yieldId, setUrl } = await setup(worker, {
      editableAmounts: true,
    });
    setUrl({
      accountId: account,
      balanceId: "default",
      yieldId,
    });

    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: customConnectors }
    );

    // A vault names its amount actions Withdraw and Deposit, as tabs; the
    // exit is selected first.
    const tabs = app.getByRole("tablist", { name: "Position actions" });
    const withdraw = tabs.getByRole("tab", { name: "Withdraw", exact: true });
    const deposit = tabs.getByRole("tab", { name: "Deposit", exact: true });

    await expect.element(withdraw).toHaveAttribute("aria-selected", "true");
    await expect.element(deposit).toHaveAttribute("aria-selected", "false");
    expect(app.getByRole("button", { name: "Deposit" }).query()).toBeNull();
    const path = window.location.pathname;
    const summary = app.getByTestId("position-summary").element();
    const exit = app.getByRole("textbox", { name: "Amount" }).element();
    enableAnimations();
    await expect
      .poll(() => matchMedia("(prefers-reduced-motion: reduce)").matches)
      .toBe(false);

    await userEvent.click(deposit);

    await expect.poll(() => exit.closest("[data-leaving]")).not.toBeNull();
    expect(tabs.element().closest("[data-leaving]")).toBeNull();
    await expect.element(deposit).toHaveAttribute("aria-selected", "true");
    await expect.element(withdraw).toHaveAttribute("aria-selected", "false");
    await expect
      .element(app.getByTestId("position-details-enter-amount"))
      .toBeInTheDocument();
    expect(window.location.pathname).toBe(path);
    expect(app.getByTestId("position-summary").element()).toBe(summary);

    // Depositing more than the wallet holds says so.
    await userEvent.click(app.getByRole("textbox", { name: "Amount" }));
    await userEvent.keyboard(moreThanHeld);
    await expect
      .element(app.getByText("Insufficient balance"))
      .toBeInTheDocument();

    await app.unmount();
  });

  it("leads with the summary and opens the details at first", async ({
    worker,
  }) => {
    const { account, customConnectors, yieldId, setUrl } = await setup(worker, {
      cappedCampaign: true,
      editableAmounts: true,
    });
    setUrl({
      accountId: account,
      balanceId: "default",
      yieldId,
    });

    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: customConnectors }
    );

    const summary = app.getByTestId("position-summary");
    await expect.element(summary.getByText("Your position")).toBeVisible();
    await expect
      .element(summary.getByText("Personalized APY", { exact: false }))
      .toBeVisible();
    await expect
      .element(summary.getByText("Projected · per year", { exact: true }))
      .toBeVisible();

    const details = app.getByTestId("position-details-disclosure");
    await expect.element(details).toHaveAttribute("aria-expanded", "true");
    await expect
      .element(app.getByTestId("personalized-reward-rate-breakdown"))
      .toBeVisible();
    // The yield's facts follow the position's Details in their own section,
    // open; no fact is listed twice: the Details hold only the position's own.
    await expect.element(app.getByText("Reward claiming")).toBeVisible();
    expect(app.getByText("Reward claiming").elements()).toHaveLength(1);

    await userEvent.click(details);
    await expect.element(details).toHaveAttribute("aria-expanded", "false");

    await app.unmount();
  });

  it("keeps both amount actions primary alongside Claim and estimates each fee as the amount changes", async ({
    worker,
  }) => {
    const { account, customConnectors, yieldId, setUrl } = await setup(worker, {
      claimableRewards: true,
      editableAmounts: true,
    });
    setUrl({
      accountId: account,
      balanceId: "default",
      yieldId,
    });

    const app = await mountWidget(
      {
        layout: "dashboard",
        appearance: {
          colorScheme: "light",
          colors: { light: { accent: "#0E7C66" } },
        },
      },
      { wallets: customConnectors }
    );

    const expectPrimary = async (name: string) => {
      const button = app.getByRole("button", { name, exact: true });
      await expect
        .element(button)
        .toHaveStyle({ backgroundColor: "rgb(14, 124, 102)" });
    };
    await expectPrimary("Claim");
    const tabs = app.getByRole("tablist", { name: "Position actions" });
    const withdraw = tabs.getByRole("tab", { name: "Withdraw", exact: true });
    await expect.element(withdraw).toHaveAttribute("aria-selected", "true");
    const amount = app.getByRole("textbox", { name: "Amount" });
    await expect.element(amount).toHaveValue("");

    // No amount to estimate: the fee line says so instead of loading forever.
    await expect.element(app.getByText("Network fee —")).toBeInTheDocument();

    await userEvent.click(amount);
    await userEvent.keyboard("{Control>}a{/Control}{Backspace}1");
    await expect.element(app.getByText(/^Network fee ≈/)).toBeInTheDocument();
    // A one-token change would disappear if both balances read "1M".
    const exitImpact = app.getByText("1,000,251 → 1,000,250 USDA");
    await expect.element(exitImpact).toBeVisible();
    await expectPrimary("Withdraw");

    // Back to no amount, the line settles again.
    await userEvent.clear(amount);
    await expect.element(exitImpact).not.toBeInTheDocument();
    await expect.element(app.getByText("Network fee —")).toBeInTheDocument();

    // The entry's line settles the same way without an amount.
    await userEvent.click(tabs.getByRole("tab", { name: "Deposit" }));
    await expect
      .element(app.getByTestId("position-details-enter-amount"))
      .toBeInTheDocument();
    await expect.element(app.getByText("Network fee —")).toBeInTheDocument();
    await userEvent.click(app.getByRole("textbox", { name: "Amount" }));
    await userEvent.keyboard("1");
    await expect
      .element(app.getByText("1,000,251 → 1,000,252 USDA"))
      .toBeVisible();
    await expectPrimary("Deposit");

    await app.unmount();
  });

  for (const layout of ["compact", "dashboard"] as const)
    it(`${layout}: Back from Review restores the deposit and amount`, async ({
      worker,
    }) => {
      const { account, customConnectors, yieldId, setUrl } = await setup(
        worker,
        {
          editableAmounts: true,
        }
      );
      setUrl({
        accountId: account,
        balanceId: "default",
        yieldId,
      });

      const app = await mountWidget({ layout }, { wallets: customConnectors });

      // The exit is offered first on a fresh visit.
      const tabs = app.getByRole("tablist", { name: "Position actions" });
      const withdraw = tabs.getByRole("tab", { name: "Withdraw", exact: true });
      const deposit = tabs.getByRole("tab", { name: "Deposit", exact: true });
      await expect.element(withdraw).toHaveAttribute("aria-selected", "true");
      await expect.element(app.getByTestId("position-summary")).toBeVisible();

      await userEvent.click(deposit);
      const amount = app.getByTestId("position-details-enter-amount");
      await expect.element(amount).toBeInTheDocument();

      await userEvent.click(app.getByRole("textbox", { name: "Amount" }));
      await userEvent.keyboard("{Control>}a{/Control}{Backspace}1");
      await userEvent.click(app.getByRole("button", { name: "Deposit" }));

      // Review of the stake replaces the position page.
      await expect
        .element(app.getByTestId("review-reward-rate"))
        .toBeInTheDocument();
      await expect.element(amount).not.toBeInTheDocument();

      await userEvent.click(app.getByRole("button", { name: "Back" }));
      await expect.element(deposit).toHaveAttribute("aria-selected", "true");
      await expect
        .element(app.getByRole("textbox", { name: "Amount" }))
        .toHaveValue("1");
      await app.unmount();
    });
});
