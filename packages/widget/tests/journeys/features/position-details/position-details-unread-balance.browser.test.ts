import { HttpResponse, http } from "msw";

import { legacyApiRoute } from "../../../mocks/api-routes.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import { describe, expect, it } from "../../support/test-extend.ts";
import { setup } from "../../trust-incentive-apy/setup.ts";

const balances = legacyApiRoute(
  "/v2/networks/:network/addresses/:address/tokens"
);

describe.for([
  ["Compact", "compact"],
  ["Dashboard", "dashboard"],
] as const)("A position's deposit form in the %s Layout", ([, layout]) => {
  it("says the balance couldn't be loaded until Retry reads it", async ({
    worker,
  }) => {
    const { account, customConnectors, setUrl } = await setup(worker, {
      editableAmounts: true,
    });
    worker.use(
      http.get(balances, () => new HttpResponse(null, { status: 400 }))
    );
    setUrl({ accountId: account });
    const app = await mountWidget({ layout }, { wallets: customConnectors });
    await app.getByRole("tab", { name: "Manage", exact: true }).click();
    await app.getByText("Trust USDA Earn").first().click();
    await app.getByRole("tab", { name: "Deposit", exact: true }).click();

    const unread = app.getByRole("button", {
      name: "Couldn't load your balance",
    });
    await expect.element(unread).toBeDisabled();

    worker.use(http.get(balances, () => HttpResponse.json([])));
    const retry = app.getByRole("button", { name: "Try again" });
    await retry.click();
    await expect.element(unread).not.toBeInTheDocument();
    await expect.element(retry).not.toBeInTheDocument();
    await expect.element(app.getByText("0 USDA available")).toBeVisible();
  });
});
