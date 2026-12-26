import { HttpResponse, delay, http } from "msw";
import { userEvent } from "vitest/browser";

import {
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { yieldApiRoute } from "../../../mocks/api-routes.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
} from "../../support/test-extend.ts";
import { waitForMs } from "../../support/wait.ts";
import { setup } from "../../trust-incentive-apy/setup.ts";

const jailedAddress = "0x1111111111111111111111111111111111111111";

/** A position staked with a jailed validator, offering a Redelegation. */
const setupJailedPosition = async (worker: TestWorker) => {
  const base = await setup(worker);
  const token = {
    name: "USDA",
    symbol: "USDA",
    decimals: 18,
    network: "avalanche-c" as const,
    coinGeckoId: "angle-usd",
    logoURI: "https://assets.stakek.it/tokens/usda.svg",
  };
  const baseYield = yieldApiYieldDtoFixture({ token });
  const stakingYield = {
    ...baseYield,
    id: base.yieldId,
    token,
    tokens: [token],
    inputTokens: [token],
    network: token.network,
    mechanics: { ...baseYield.mechanics, requiresValidatorSelection: true },
    status: { enter: true, exit: true },
  };
  // The API lists the jailed validator too; the picker leaves it out.
  const validators = [
    yieldApiValidatorFixture({
      address: jailedAddress,
      name: "Chainflow",
      preferred: true,
      status: "jailed",
    }),
    yieldApiValidatorFixture({
      address: "0x2222222222222222222222222222222222222222",
      name: "Everstake",
      preferred: true,
    }),
  ];
  worker.use(
    http.get(yieldApiRoute("/v1/yields"), () =>
      HttpResponse.json({
        items: [stakingYield],
        total: 1,
        offset: 0,
        limit: 1,
      })
    ),
    http.get(yieldApiRoute(`/v1/yields/${base.yieldId}`), () =>
      HttpResponse.json(stakingYield)
    ),
    http.get(yieldApiRoute("/v1/yields/:yieldId/validators"), () =>
      HttpResponse.json({ items: validators, total: 1, offset: 0, limit: 20 })
    ),
    http.post(yieldApiRoute("/v1/yields/balances"), () =>
      HttpResponse.json({
        items: [
          {
            yieldId: base.yieldId,
            balances: [
              yieldBalanceFixture({
                address: base.account,
                type: "active",
                amount: "0.1",
                amountRaw: "100000000000000000",
                amountUsd: "0.10",
                token,
                validator: yieldApiValidatorFixture({
                  address: jailedAddress,
                  name: "Chainflow",
                  status: "jailed",
                }),
                pendingActions: [
                  {
                    intent: "manage",
                    type: "RESTAKE",
                    passthrough: "redelegate",
                    arguments: {
                      fields: [
                        {
                          name: "validatorAddress",
                          label: "Validator",
                          type: "address",
                          required: true,
                        },
                      ],
                    },
                  },
                ],
              }),
            ],
          },
        ],
        errors: [],
      })
    )
  );
  base.setUrl({
    accountId: base.account,
    balanceId: `validator::${jailedAddress}`,
    yieldId: base.yieldId,
  });
  return base;
};

const sheetOpen = (root: ParentNode) =>
  root.querySelector('[role="dialog"]') !== null;
const onPositionPage = (root: ParentNode) =>
  root.querySelector('[data-testid^="pending-action-card-"]') !== null;

describe("Changing validator", () => {
  it("picks a validator other than the one it leaves, then reviews the move, the page never showing between them", async ({
    worker,
  }) => {
    const base = await setupJailedPosition(worker);
    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: base.customConnectors }
    );

    await userEvent.click(
      app.getByRole("button", { name: "Change validator" })
    );
    const sheet = app.getByRole("dialog");
    await expect.element(sheet.getByText("Everstake")).toBeVisible();
    expect(sheet.getByText("Chainflow").query()).toBeNull();

    // Every DOM change from the choice on: the sheet closes only once the
    // position's page is gone.
    const pageWithoutSheet: boolean[] = [];
    const observer = new MutationObserver(() => {
      pageWithoutSheet.push(!sheetOpen(app.root) && onPositionPage(app.root));
    });
    observer.observe(app.root, { childList: true, subtree: true });

    await userEvent.click(app.getByText("Everstake"));
    await expect
      .element(app.getByRole("button", { name: "Confirm" }))
      .toBeVisible();
    await expect.poll(() => sheetOpen(app.root)).toBe(false);
    observer.disconnect();

    expect(pageWithoutSheet).not.toContain(true);
    await expect
      .element(app.getByTestId("review-redelegate-from"))
      .toBeVisible();
    await expect.element(app.getByTestId("review-redelegate-to")).toBeVisible();
    expect(
      app.getByTestId("review-redelegate-from").element().textContent
    ).toContain("Chainflow");
    expect(
      app.getByTestId("review-redelegate-to").element().textContent
    ).toContain("Everstake");

    // Back on the page, the sheet stays closed until asked for again.
    await userEvent.click(app.getByTestId("position-page-back"));
    await expect
      .element(app.getByRole("button", { name: "Change validator" }))
      .toBeVisible();
    await waitForMs(300);
    expect(sheetOpen(app.root)).toBe(false);
    await userEvent.click(
      app.getByRole("button", { name: "Change validator" })
    );
    await expect
      .element(sheet.getByRole("option", { name: /Everstake/ }))
      .toHaveAttribute("aria-selected", "true");

    await app.unmount();
  });

  it("searches inside the open picker, which stays open until a result is chosen and opens again unfiltered", async ({
    worker,
  }) => {
    const base = await setupJailedPosition(worker);
    // Only a search by name finds Figment, and its answer takes a while; a
    // lookup of its address, as a Review naming it reads it, finds it too.
    const figment = "0x3333333333333333333333333333333333333333";
    worker.use(
      http.get(
        yieldApiRoute("/v1/yields/:yieldId/validators"),
        async ({ request }) => {
          const params = new URL(request.url).searchParams;
          const lookedUp = params
            .getAll("addresses")
            .flatMap((value) => value.split(","))
            .includes(figment);
          if (!params.get("name") && !lookedUp) return;
          await delay(200);
          return HttpResponse.json({
            items: [
              yieldApiValidatorFixture({
                address: figment,
                name: "Figment",
              }),
            ],
            total: 1,
            offset: 0,
            limit: 20,
          });
        }
      )
    );
    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: base.customConnectors }
    );

    await userEvent.click(
      app.getByRole("button", { name: "Change validator" })
    );
    const sheet = app.getByRole("dialog");
    await expect.element(sheet.getByText("Everstake")).toBeVisible();

    const sheetClosed: boolean[] = [];
    const observer = new MutationObserver(() => {
      sheetClosed.push(!sheetOpen(app.root));
    });
    observer.observe(app.root, { childList: true, subtree: true });

    await userEvent.fill(
      sheet.getByRole("combobox", {
        name: "Search for validators by address or name",
      }),
      "Figment"
    );
    await expect.element(sheet.getByText("Figment")).toBeVisible();
    observer.disconnect();
    expect(sheetClosed).not.toContain(true);

    await userEvent.click(sheet.getByText("Figment"));
    await expect.element(app.getByTestId("review-redelegate-to")).toBeVisible();
    expect(
      app.getByTestId("review-redelegate-to").element().textContent
    ).toContain("Figment");

    // Back on the page, the picker opens again on the whole list.
    await userEvent.click(app.getByTestId("position-page-back"));
    await userEvent.click(
      app.getByRole("button", { name: "Change validator" })
    );
    const reopened = app.getByRole("dialog");
    await expect.element(reopened.getByText("Everstake")).toBeVisible();
    await expect
      .element(
        reopened.getByRole("combobox", {
          name: "Search for validators by address or name",
        })
      )
      .toHaveValue("");
    expect(reopened.getByText("Figment").query()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await expect
      .element(app.getByRole("button", { name: "Change validator" }))
      .toHaveFocus();

    await app.unmount();
  });

  it("starts one Review however often the validator is chosen before it shows", async ({
    worker,
  }) => {
    const base = await setupJailedPosition(worker);
    const app = await mountWidget(
      { layout: "dashboard" },
      { wallets: base.customConnectors }
    );

    await userEvent.click(
      app.getByRole("button", { name: "Change validator" })
    );
    const everstake = app.getByRole("dialog").getByText("Everstake");
    await expect.element(everstake).toBeVisible();
    const row = everstake.element() as HTMLElement;
    row.click();
    await waitForMs(0);
    row.click();
    await expect
      .element(app.getByRole("button", { name: "Confirm" }))
      .toBeVisible();

    // One Review only: back leads to the position's page.
    await userEvent.click(app.getByTestId("position-page-back"));
    await expect
      .element(app.getByRole("button", { name: "Change validator" }))
      .toBeVisible();

    await app.unmount();
  });
});
