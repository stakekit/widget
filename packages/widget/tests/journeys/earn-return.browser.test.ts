import { http, HttpResponse } from "msw";
import { onTestFinished } from "vitest";
import { page, userEvent } from "vitest/browser";

import { formatAddress } from "../../src/shared/lib/general.ts";
import { yieldApiYieldDtoFixture } from "../fixtures/index.ts";
import type { TokenDto } from "../generated/legacy-api-types.ts";
import { legacyApiRoute, yieldApiRoute } from "../mocks/api-routes.ts";
import { setUrl } from "./deep-links-flow/utils.ts";
import { setup } from "./staking-flow/setup.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

type AmountRow = Readonly<{
  max: string | null | undefined;
  notes: ReadonlyArray<string>;
}>;

/** What the amount's Max and network-fee row shows, or `null` without Earn. */
const amountRow = (root: ParentNode): AmountRow | null => {
  const section = [
    ...root.querySelectorAll('[data-testid="stake-token-section"]'),
  ].find((element) => element.closest("[data-leaving]") === null);
  const panel = section?.parentElement;
  if (!panel) return null;
  return {
    max: panel.querySelector('[data-testid="stake-token-section-max-button"]')
      ?.textContent,
    notes: [...panel.querySelectorAll("span, p")]
      .map((element) => element.textContent ?? "")
      .filter((text) => /^(Network fee|Max leaves)/.test(text)),
  };
};

/** The row in every animation frame until `stop`. */
const recordRows = (root: ParentNode) => {
  const rows: Array<AmountRow | null> = [];
  const state = { recording: true };
  const onFrame = () => {
    rows.push(amountRow(root));
    if (state.recording) requestAnimationFrame(onFrame);
  };
  requestAnimationFrame(onFrame);
  return {
    /** The row in the first frame that drew Earn. */
    first: () => rows.find((row) => row !== null),
    stop: () => {
      state.recording = false;
    },
  };
};

/** Earn with an amount typed and its Max and fee row filled in. */
const earnWithFees = async (
  worker: Parameters<typeof setup>[0],
  layout: "compact" | "dashboard" = "compact"
) => {
  const { account, customConnectors } = await setup(worker);
  const app = await mountWidget({ layout }, { wallets: customConnectors });
  await expect
    .element(app.getByText(formatAddress(account)).first())
    .toBeInTheDocument();
  await userEvent.click(app.getByTestId("number-input"));
  await userEvent.keyboard("0.1");
  await expect
    .element(app.getByText(/^Network fee ≈/).first())
    .toBeInTheDocument();
  await expect
    .element(app.getByText(/^Max leaves/).first())
    .toBeInTheDocument();
  const row = amountRow(app.root);
  expect(row?.max).toBe("Max");
  return { app, row };
};

describe("Returning to Earn", () => {
  it("Dashboard: Manage and back keeps the original category draft", async ({
    worker,
  }) => {
    const { app } = await earnWithFees(worker, "dashboard");
    const tab = (name: string) => app.getByRole("tab", { name, exact: true });
    const category = app
      .getByTestId("tabs-section")
      .getByRole("tab", { selected: true })
      .element().textContent;
    if (!category) throw new Error("No selected category");
    await expect.element(app.getByTestId("number-input")).toHaveValue("0.1");
    await tab("Manage").click();
    await expect
      .element(tab("Manage"))
      .toHaveAttribute("aria-selected", "true");
    await tab(category).click();
    await expect.element(app.getByTestId("number-input")).toHaveValue("0.1");
  });
  it("keeps the amount and action above a resized keyboard viewport", async ({
    worker,
  }) => {
    const { innerWidth, innerHeight } = window;
    try {
      await page.viewport(390, 844);
      const { app } = await earnWithFees(worker);
      const input = app.getByTestId("number-input");
      const action = app
        .getByRole("button", { name: "Stake", exact: true })
        .last();
      await expect.element(action).toBeEnabled();
      await page.viewport(390, 420);
      await expect
        .poll(() => action.element().getBoundingClientRect().bottom)
        .toBeLessThanOrEqual(420);
      const amount = input.element().getBoundingClientRect();
      expect(amount.top).toBeGreaterThanOrEqual(0);
      expect(amount.bottom).toBeLessThan(
        action.element().getBoundingClientRect().top
      );
      await userEvent.click(action);
      await expect
        .element(app.getByRole("button", { name: "Confirm", exact: true }))
        .toBeInTheDocument();
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
  });
  it("Compact: Back from Review shows the Max and network-fee row in its first frame", async ({
    worker,
  }) => {
    const { app, row } = await earnWithFees(worker);
    await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
    await expect
      .element(app.getByRole("button", { exact: true, name: "Confirm" }))
      .toBeInTheDocument();

    const recording = recordRows(app.root);
    await userEvent.click(app.getByRole("button", { name: "Back" }));
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
    recording.stop();

    expect(recording.first()).toEqual(row);
  });

  it("Compact: Back from Review keeps a deep link's token under the typed amount", async ({
    worker,
  }) => {
    const { customConnectors, yieldOp } = await setup(worker);
    // The wallet holds far more USDC than the AVAX the link leads to.
    const usdc: TokenDto = {
      name: "USD Coin",
      symbol: "USDC",
      decimals: 6,
      network: "avalanche-c",
      address: "0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e",
    };
    const avax: TokenDto = {
      name: "Avalanche C Chain",
      symbol: "AVAX",
      decimals: 18,
      network: "avalanche-c",
      coinGeckoId: "avalanche-2",
      logoURI: "https://assets.stakek.it/tokens/avax.svg",
    };
    const base = yieldApiYieldDtoFixture();
    const usdcYield = yieldApiYieldDtoFixture({
      id: "avalanche-usdc-lending",
      network: "avalanche-c",
      token: usdc,
      tokens: [usdc],
      inputTokens: [usdc],
      mechanics: { ...base.mechanics, type: "lending", gasFeeToken: avax },
    });
    const avaxYield = yieldApiYieldDtoFixture({
      id: yieldOp.id,
      network: "avalanche-c",
      token: avax,
      tokens: [avax],
      inputTokens: [avax],
      mechanics: { ...base.mechanics, type: "staking", gasFeeToken: avax },
    });
    const holdings = [
      { token: avax, amount: "6", availableYields: [avaxYield.id] },
      { token: usdc, amount: "1000", availableYields: [usdcYield.id] },
    ];
    const items = [usdcYield, avaxYield];
    worker.use(
      http.get(legacyApiRoute("/v1/tokens"), () =>
        HttpResponse.json(
          holdings.map(({ token, availableYields }) => ({
            token,
            availableYields,
          }))
        )
      ),
      http.get(
        legacyApiRoute("/v2/networks/:network/addresses/:address/tokens"),
        () => HttpResponse.json(holdings)
      ),
      http.post(legacyApiRoute("/v1/tokens/prices"), () =>
        HttpResponse.json({
          "avalanche-c-undefined": { price: 40, price_24_h: 0 },
          [`avalanche-c-${usdc.address}`]: { price: 1, price_24_h: 0 },
        })
      ),
      http.get(yieldApiRoute("/v1/yields"), () =>
        HttpResponse.json({
          items,
          total: items.length,
          offset: 0,
          limit: items.length,
        })
      )
    );
    const { href } = window.location;
    onTestFinished(() => window.history.replaceState({}, "", href));
    setUrl({ yieldId: avaxYield.id });
    const app = await mountWidget({}, { wallets: customConnectors });
    const token = app
      .getByTestId("select-token")
      .getByText("AVAX", { exact: true });
    await expect.element(token).toBeInTheDocument();
    await userEvent.click(app.getByTestId("number-input"));
    await userEvent.keyboard("1.5");
    await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
    await expect
      .element(app.getByRole("button", { exact: true, name: "Confirm" }))
      .toBeInTheDocument();

    await userEvent.click(app.getByRole("button", { name: "Back" }));

    await expect.element(app.getByTestId("number-input")).toHaveValue("1.5");
    await expect.element(token).toBeInTheDocument();
    await expect
      .element(app.getByRole("button", { name: "Stake" }).last())
      .toBeEnabled();
  });

  it("Compact: Earn → Activity → Earn shows the Max and network-fee row in its first frame", async ({
    worker,
  }) => {
    const { app, row } = await earnWithFees(worker);
    await app.getByRole("tab", { name: "Activity" }).click();
    await expect
      .element(app.getByRole("tab", { name: "Activity", selected: true }))
      .toBeInTheDocument();
    await expect.poll(() => amountRow(app.root), { timeout: 3000 }).toBeNull();

    const recording = recordRows(app.root);
    await app.getByRole("tab", { name: "Earn", exact: true }).click();
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
    recording.stop();

    expect(recording.first()).toEqual(row);
  });
});
