import { HttpResponse, http } from "msw";
import { userEvent } from "vitest/browser";

import {
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
} from "../fixtures/index.ts";
import type { TokenDto } from "../generated/legacy-api-types.ts";
import { legacyApiRoute, yieldApiRoute } from "../mocks/api-routes.ts";
import { frames, rowsCover, settles } from "../support/list-rows.ts";
import { type MountedWidget, mountWidget } from "./support/mount-widget.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
} from "./support/test-extend.ts";

const eth: TokenDto = {
  network: "ethereum",
  name: "Ethereum",
  symbol: "ETH",
  decimals: 18,
  coinGeckoId: "ethereum",
  logoURI: "https://assets.stakek.it/tokens/eth.svg",
};

/** ETH, then 499 ERC-20 tokens, each in every yield. */
const tokens: ReadonlyArray<TokenDto> = [
  eth,
  ...Array.from({ length: 499 }, (_, index): TokenDto => ({
    network: "ethereum",
    name: `Token ${index + 1}`,
    symbol: `TKN${index + 1}`,
    decimals: 18,
    address: `0x${(index + 1).toString(16).padStart(40, "0")}`,
  })),
];

/**
 * 45 yields in runs of three types, so the yield sheet has three groups. One
 * reward rate keeps them in this order: the sheet opens on the chosen yield,
 * and from the first the list starts at its top. Opened further down, it
 * measures the rows above only as they scroll in, and moves to keep its place.
 */
const yields = (["staking", "lending", "vault"] as const).flatMap((type) =>
  Array.from({ length: 15 }, (_, index) =>
    yieldApiYieldDtoFixture({
      id: `ethereum-eth-${type}-${index}`,
      network: "ethereum",
      token: eth,
      tokens: [eth],
      inputTokens: [eth],
      outputToken: eth,
      metadata: {
        ...yieldApiYieldDtoFixture().metadata,
        name: `${type} yield ${index}`,
      },
      rewardRate: { total: 0.05, rateType: "APY", components: [] },
      mechanics: {
        ...yieldApiYieldDtoFixture().mechanics,
        type,
        gasFeeToken: eth,
        // The first yield, chosen on load, asks for a validator.
        requiresValidatorSelection: type === "staking" && index === 0,
      },
    })
  )
);

/** 20 preferred validators, then 40 others. */
const validators = Array.from({ length: 60 }, (_, index) =>
  yieldApiValidatorFixture({
    address: `0x${(index + 1).toString(16).padStart(40, "a")}`,
    name: `Validator ${index + 1}`,
    preferred: index < 20,
  })
);

const useLists = (worker: TestWorker) =>
  worker.use(
    http.get(legacyApiRoute("/v1/tokens"), () =>
      HttpResponse.json(
        tokens.map((token) => ({
          token,
          availableYields: yields.map((item) => item.id),
        }))
      )
    ),
    http.get(yieldApiRoute("/v1/yields"), () =>
      HttpResponse.json({
        items: yields,
        total: yields.length,
        offset: 0,
        limit: yields.length,
      })
    ),
    http.get(yieldApiRoute("/v1/yields/:yieldId"), ({ params }) =>
      HttpResponse.json(yields.find((item) => item.id === params.yieldId))
    ),
    http.get(yieldApiRoute("/v1/yields/:yieldId/validators"), () =>
      HttpResponse.json({
        items: validators,
        total: validators.length,
        offset: 0,
        limit: validators.length,
      })
    )
  );

/** The sheet's options, apart from those of a `Select` in it. */
const optionsList = '[role="listbox"]:has([data-index])';

/** The open sheet and the element that scrolls its options. */
const openSheet = async (app: MountedWidget) => {
  const sheet = await app.getByTestId("select-modal__container").findElement();
  const listbox = sheet.querySelector(optionsList);
  const scroller = listbox?.parentElement;
  if (scroller == null) throw new Error("No options");
  return { sheet, scroller };
};

/**
 * Opens a sheet by `open`, and samples every frame until it shows: how much
 * of its list its rows cover on the first frame it is drawn.
 */
const coverOnOpen = async (app: MountedWidget, open: () => Promise<void>) => {
  const covers: Array<number> = [];
  let sampling = true;
  const sample = () => {
    const sheet = app.getByTestId("select-modal__container").query();
    const listbox = sheet?.querySelector(optionsList);
    if (listbox?.parentElement != null) {
      covers.push(rowsCover(listbox.parentElement));
    }
    if (sampling) requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
  await open();
  await expect.poll(() => covers.length).toBeGreaterThan(5);
  sampling = false;
  return covers;
};

/**
 * Scrolls the sheet's list a step at a time, as a wheel does, and records
 * where each step lands, how much of the list its rows cover and whether
 * the list settles there.
 */
const scrollThrough = async (scroller: HTMLElement, step: number) => {
  // First-frame coverage doesn't mean the virtualizer has measured its rows.
  // A scroll during initial sizing is anchored to a row, not a pixel offset.
  expect(await settles(scroller)).toBe(true);
  const end = scroller.scrollHeight - scroller.clientHeight;
  const landed: Array<readonly [number, number, number, boolean]> = [];
  for (let top = step; top < Math.min(end, step * 12); top += step) {
    scroller.scrollTop = top;
    await frames(3);
    const rested = await settles(scroller);
    landed.push([
      top,
      Math.round(scroller.scrollTop),
      rowsCover(scroller),
      rested,
    ]);
  }
  return landed;
};

const settled = (landed: ReadonlyArray<readonly [number, ...Array<unknown>]>) =>
  landed.map(([top]) => [top, top, 1, true]);

describe("Picker lists", () => {
  it(
    "show their rows from the first frame, stay where scrolled and settle",
    { timeout: 60_000 },
    async ({ worker }) => {
      useLists(worker);
      const app = await mountWidget();

      for (const [trigger, search] of [
        ["select-token", "TKN12"],
        ["select-opportunity", "lending"],
      ] as const) {
        const covers = await coverOnOpen(app, () =>
          app.getByTestId(trigger).click()
        );
        // Drawn with its rows in view, and never empty while open.
        expect(covers).toEqual(covers.map(() => 1));
        const { sheet, scroller } = await openSheet(app);
        const landed = await scrollThrough(scroller, 150);
        expect(landed).toEqual(settled(landed));

        const field = sheet.querySelector<HTMLInputElement>(
          '[data-testid="select-modal__search-input"]'
        );
        if (field === null) throw new Error("No search field");
        await userEvent.type(field, search);
        await userEvent.clear(field);
        await expect.poll(() => rowsCover(scroller)).toBe(1);
        expect(await settles(scroller)).toBe(true);

        // Closed and opened again at once: its rows show from the start.
        await userEvent.keyboard("{Escape}");
        const again = await coverOnOpen(app, () =>
          app.getByTestId(trigger).click()
        );
        expect(again).toEqual(again.map(() => 1));
        await userEvent.keyboard("{Escape}");
        await expect
          .element(app.getByTestId("select-modal__container"))
          .not.toBeInTheDocument();
      }

      await app.getByRole("button", { name: "Change" }).last().click();
      await app.getByRole("button", { name: "View all" }).click();
      const { scroller } = await openSheet(app);
      await expect
        .poll(() => scroller.querySelectorAll('[role="option"]').length)
        .toBeGreaterThan(5);
      const landed = await scrollThrough(scroller, 150);
      expect(landed).toEqual(settled(landed));

      await app.unmount();
    }
  );
});
