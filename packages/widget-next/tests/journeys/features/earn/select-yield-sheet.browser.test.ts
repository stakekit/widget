import { HttpResponse, http } from "msw";
import { page, userEvent } from "vitest/browser";

import {
  yieldApiYieldDtoFixture,
  yieldRiskSummaryFixture,
} from "../../../fixtures/index.ts";
import type { YieldDto } from "../../../generated/yield-api-types.ts";
import { legacyApiRoute, yieldApiRoute } from "../../../mocks/api-routes.ts";
import { mountWidget } from "../../support/mount-widget.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
} from "../../support/test-extend.ts";

const token = {
  name: "Ethereum",
  symbol: "ETH",
  decimals: 18,
  network: "ethereum",
  coinGeckoId: "ethereum",
  logoURI: "https://assets.stakek.it/tokens/eth.svg",
} as const;

const base = yieldApiYieldDtoFixture({ token, tokens: [token] });

const yieldOf = ({
  id,
  name,
  rateType,
  total,
  type,
  risk,
}: {
  readonly id: string;
  readonly name: string;
  readonly rateType: "APY" | "APR";
  readonly total: number;
  readonly type: "staking" | "lending";
  readonly risk?: {
    readonly rating: string;
    readonly score: number | null;
    readonly source: "credora" | "stakingRewards";
  };
}) =>
  yieldApiYieldDtoFixture({
    id,
    token,
    tokens: [token],
    inputTokens: [token],
    outputToken: token,
    rewardRate: { rateType, total, components: [] },
    metadata: { ...base.metadata, name },
    mechanics: { ...base.mechanics, type },
    risk: yieldRiskSummaryFixture({ ratings: risk ? [risk] : [] }),
  });

/** Serves `yields` as ETH's only yields. */
const serve = (worker: TestWorker, yields: ReadonlyArray<YieldDto>) =>
  worker.use(
    http.get(legacyApiRoute("/v1/tokens"), () =>
      HttpResponse.json([
        { token, availableYields: yields.map((item) => item.id) },
      ])
    ),
    http.get(yieldApiRoute("/v1/yields"), () =>
      HttpResponse.json({
        items: yields,
        total: yields.length,
        offset: 0,
        limit: yields.length,
      })
    ),
    ...yields.map((item) =>
      http.get(yieldApiRoute(`/v1/yields/${item.id}`), () =>
        HttpResponse.json(item)
      )
    )
  );

/** Mounts the widget and opens the yield sheet. */
const openSheet = async () => {
  const app = await mountWidget();
  await app.getByTestId("select-opportunity").click();
  const sheet = app.getByTestId("select-modal__container");
  await expect.element(sheet).toBeVisible();
  return { app, sheet };
};

/** The element showing exactly `text` inside the option `id`. */
const leafWithText = (row: Element, text: string) => {
  const leaf = [...row.querySelectorAll("*")].find(
    (element) =>
      element.children.length === 0 && element.textContent?.trim() === text
  );
  if (!leaf) throw new Error(`No "${text}" in ${row.textContent}`);
  return leaf;
};

const lineCount = (element: Element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  const tops = new Set(
    [...range.getClientRects()].map((rect) => Math.round(rect.top))
  );
  return tops.size;
};

describe("Select yield sheet", () => {
  it("heads a group with the rate type all its rows share and keeps rates on one line", async ({
    worker,
  }) => {
    await page.viewport(360, 800);
    serve(worker, [
      yieldOf({
        id: "staking-a",
        name: "Simply Staking: Premium Pooled ETH Staking With A Long Name",
        rateType: "APY",
        total: 0.0204,
        type: "staking",
      }),
      yieldOf({
        id: "staking-b",
        name: "Meria Pooled ETH Staking",
        rateType: "APY",
        total: 0.0186,
        type: "staking",
      }),
      yieldOf({
        id: "lending-a",
        name: "Aave Lending",
        rateType: "APY",
        total: 0.03,
        type: "lending",
      }),
      yieldOf({
        id: "lending-b",
        name: "Compound Lending",
        rateType: "APR",
        total: 0.04,
        type: "lending",
      }),
    ]);

    const { app, sheet } = await openSheet();
    const row = (id: string) =>
      sheet.getByTestId(new RegExp(`^select-opportunity__item_${id}-`));

    // The staking group shares APY: its header says it once, the rows don't.
    await expect.element(row("staking-a")).toBeVisible();
    await expect.element(row("lending-b")).toBeInTheDocument();
    expect(row("staking-a").element().textContent).not.toContain("APY");
    expect(row("staking-b").element().textContent).not.toContain("APY");

    // The lending group mixes rate types, so each row keeps its own label:
    // its type alone, with no period it averages over.
    expect(leafWithText(row("lending-a").element(), "APY")).toBeTruthy();
    expect(leafWithText(row("lending-b").element(), "APR")).toBeTruthy();
    const headers = sheet.getByText("APY", { exact: true }).elements();
    expect(headers).toHaveLength(2);
    const header = headers[0];

    // The header's rate type and the rates share one right edge, on the
    // chosen row and the others alike.
    const right = (element: Element | undefined) =>
      Math.round(element?.getBoundingClientRect().right ?? Number.NaN);
    expect(right(leafWithText(row("staking-a").element(), "2.04%"))).toBe(
      right(header)
    );
    expect(right(leafWithText(row("staking-b").element(), "1.86%"))).toBe(
      right(header)
    );

    // A rate beside a long name stays on one line.
    expect(lineCount(leafWithText(row("staking-a").element(), "2.04%"))).toBe(
      1
    );
    expect(lineCount(leafWithText(row("staking-b").element(), "1.86%"))).toBe(
      1
    );

    await app.unmount();
  });

  it("lists a sorted list as one run, without type headers, and changes the sort", async ({
    worker,
  }) => {
    await page.viewport(360, 800);
    serve(worker, [
      yieldOf({
        id: "lending-a",
        name: "Aave Lending",
        rateType: "APY",
        total: 0.06,
        type: "lending",
        risk: { rating: "B", score: 3, source: "credora" },
      }),
      yieldOf({
        id: "staking-a",
        name: "Lido Staking",
        rateType: "APY",
        total: 0.03,
        type: "staking",
        risk: { rating: "A", score: 1, source: "credora" },
      }),
    ]);

    const { app, sheet } = await openSheet();
    const rows = () =>
      sheet
        .getByTestId(/^select-opportunity__item_/)
        .elements()
        .map((element) => element.getAttribute("data-testid"));

    // The recommended order heads each type's run.
    const lendingHeaders = () =>
      sheet
        .getByText("Lending", { exact: true })
        .elements()
        .filter((element) => element.checkVisibility()).length;
    await expect.poll(lendingHeaders).toBe(1);

    // The sort control beside the search field names the sort it applies.
    await userEvent.click(
      sheet.getByRole("combobox", { name: /^Sort yields/ })
    );
    await userEvent.click(page.getByRole("option", { name: "Lowest risk" }));
    await expect
      .element(
        sheet.getByRole("combobox", { name: "Sort yields: Lowest risk" })
      )
      .toBeInTheDocument();

    // A sort lists one run, in its order.
    await expect.poll(lendingHeaders).toBe(0);
    await expect
      .poll(rows)
      .toEqual([
        expect.stringMatching(/^select-opportunity__item_staking-a-/),
        expect.stringMatching(/^select-opportunity__item_lending-a-/),
      ]);

    await app.unmount();
  });

  it("names the rater of a risk rating to screen readers", async ({
    worker,
  }) => {
    await page.viewport(360, 800);
    serve(worker, [
      yieldOf({
        id: "rated",
        name: "Morpho USDC Vault",
        rateType: "APY",
        total: 0.05,
        type: "lending",
        risk: { rating: "A", score: 1, source: "credora" },
      }),
    ]);

    const { app, sheet } = await openSheet();
    const row = sheet.getByTestId(/^select-opportunity__item_rated-/);

    await expect.element(row).toBeVisible();
    await expect
      .element(row.getByText("Risk A", { exact: true }))
      .toBeVisible();
    expect(row.element().textContent).toContain("Rated by Credora");

    await app.unmount();
  });
});
