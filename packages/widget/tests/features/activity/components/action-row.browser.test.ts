/**
 * Activity's row (spec §4) laid out in Chromium: two lines at any width,
 * the action level with its amount and the provider level with its time, a
 * voided amount struck, and the selected row outlined. Ported from the old
 * package's `activity-action-list-item-layout.browser.test.tsx`.
 */
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { ActionRow } from "../../../../src/features/activity/components/action-row.ts";
import type { YieldActivityItem } from "../../../../src/features/activity/model/activity-action.ts";
import { Box } from "../../../../src/ui/index.ts";
import {
  yieldApiActionFixture,
  yieldApiProviderFixture,
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { mountView } from "../../../support/mount-view.ts";

const now = DateTime.makeUnsafe("2026-07-28T15:00:00.000Z");
const ago = (minutes: number) => DateTime.subtract(now, { minutes });

/** A yield of the Ethereum token `symbol`, run by the provider `provider`. */
const yieldOf = (symbol: string, name: string, provider: string) => ({
  ...yieldApiYieldFixture({
    id: `${symbol}-${provider}`,
    token: {
      name,
      symbol,
      decimals: 18,
      network: "ethereum",
      logoURI: `https://assets.stakek.it/tokens/${symbol}.svg`,
    },
  }),
  provider: yieldApiProviderFixture({ id: provider, name: provider }),
});

const item = (
  action: Parameters<typeof yieldApiActionFixture>[0],
  yieldData: YieldActivityItem["yieldData"]
): YieldActivityItem => ({
  _tag: "yield",
  actionData: yieldApiActionFixture({
    ...action,
    yieldId: yieldData?.id ?? "unlisted-yield",
  }),
  validatorsData: [],
  walletScope: {} as never,
  yieldData,
});

/** A long amount and provider, a failed exit, one in flight, and an unlisted yield. */
const rows = {
  completed: item(
    {
      id: "completed",
      amount: "1234567.891",
      status: "SUCCESS",
      createdAt: ago(60 * 26),
    },
    yieldOf(
      "wstETH",
      "Wrapped Staked Ether",
      "The Ape Foundation Liquid Staking"
    )
  ),
  failed: item(
    {
      id: "failed",
      type: "UNSTAKE",
      amount: "1",
      status: "FAILED",
      createdAt: ago(25),
      completedAt: ago(21),
    },
    yieldOf("POL", "Polygon", "Lido")
  ),
  processing: item(
    { id: "processing", amount: "0.001", status: "PROCESSING", createdAt: now },
    yieldOf("POL", "Polygon", "StakeKit")
  ),
  // A Yield the API no longer lists: no token, no provider.
  unknownToken: item(
    {
      id: "unlisted",
      amount: "0.1",
      amountUsd: "0.14",
      status: "SUCCESS",
      createdAt: ago(360),
    },
    null
  ),
} as const;

/** Rows as Activity's list draws them, in a size container `width` wide. */
const mountRows = (
  width: number,
  shown: ReadonlyArray<YieldActivityItem> = Object.values(rows),
  selected: YieldActivityItem | null = null
) =>
  Effect.gen(function* () {
    const { configuration, translator } = yield* instanceShare();
    return yield* mountView((h) =>
      Box(h)
        .attr("style", `container-type:inline-size;width:${width}px`)
        .children(
          ...shown.map((action) =>
            ActionRow(h, {
              action,
              configuration,
              externalProgress: new Map(),
              locale: "en-US",
              presentationTime: { now, timeZone: DateTime.zoneMakeLocal() },
              selected: action === selected,
              t: translator.t,
              onPress: {} as never,
            })
          )
        )
    );
  });

const rowsIn = (root: Element) => [
  ...root.querySelectorAll<HTMLElement>('[data-testid^="activity-list-item"]'),
];

/** The leaf text element in `root` reading exactly `text`. */
const exactText = (root: Element, text: string) => {
  const found = [...root.querySelectorAll<HTMLElement>("*")].find(
    (element) => element.childElementCount === 0 && element.textContent === text
  );
  if (found === undefined) throw new Error(`No text ${text}`);
  return found;
};

/** One line box tall: less than two line heights. */
const isOneLine = (element: HTMLElement) =>
  element.getBoundingClientRect().height <
  Number.parseFloat(getComputedStyle(element).lineHeight) * 1.5;

/** Whether the texts `a` and `b` sit on one line: each one's middle within the other. */
const sameLine = (root: Element, a: string, b: string) => {
  const [first, second] = [a, b].map((text) =>
    exactText(root, text).getBoundingClientRect()
  );
  const within = (inner: DOMRect, outer: DOMRect) =>
    inner.top + inner.height / 2 > outer.top &&
    inner.top + inner.height / 2 < outer.bottom;
  return (
    first !== undefined &&
    second !== undefined &&
    within(first, second) &&
    within(second, first)
  );
};

describe("Activity rows", () => {
  it.effect.each([400, 720])(
    "keeps every row two lines tall at %ipx, with nothing wrapping",
    (width) =>
      Effect.gen(function* () {
        const root = yield* mountRows(width);
        const shown = rowsIn(root);
        const heights = shown.map((row) => row.getBoundingClientRect().height);

        expect(shown).toHaveLength(4);
        expect(new Set(heights).size).toBe(1);
        for (const row of shown) {
          expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
          for (const text of row.querySelectorAll<HTMLElement>("*")) {
            // An avatar's initials are its artwork, not a line of text.
            if (text.closest('[aria-hidden="true"]')) continue;
            if (text.childElementCount === 0 && text.textContent) {
              expect(isOneLine(text), text.textContent).toBe(true);
            }
          }
        }
        expect(exactText(root, "+1.23M wstETH").checkVisibility()).toBe(true);
      })
  );

  it.effect(
    "puts the action beside its amount over the provider and status beside the time",
    () =>
      Effect.gen(function* () {
        const root = yield* mountRows(400);
        // Each line's start and end share a row; the lines are apart.
        expect(sameLine(root, "\u22121 POL", "Unstake POL")).toBe(true);
        expect(sameLine(root, "Ended 21m ago", "via Lido")).toBe(true);
        expect(sameLine(root, "Unstake POL", "via Lido")).toBe(false);
        // A decoration a box inside the row draws reaches the text in it.
        const struck = (text: string) => {
          const row = exactText(root, text).closest("button");
          return [...(row?.querySelectorAll<HTMLElement>("span") ?? [])].some(
            (box) =>
              box.textContent === text &&
              getComputedStyle(box).textDecorationLine.includes("line-through")
          );
        };
        expect(struck("\u22121 POL")).toBe(true);
        expect(struck("+0.001 POL")).toBe(false);
      })
  );

  it.effect.each([
    [["A"], "via A"],
    [["A", "B"], "via A + 1 more"],
    [["A", "B", "C"], "via A + 2 more"],
  ] as const)("counts the validators it doesn't name, of %j", ([names, line]) =>
    Effect.gen(function* () {
      const root = yield* mountRows(400, [
        {
          ...rows.completed,
          validatorsData: names.map((name) =>
            Schema.decodeSync(EarnValidator)(yieldApiValidatorFixture({ name }))
          ),
        },
      ]);
      expect(exactText(root, line).checkVisibility()).toBe(true);
    })
  );

  it.effect("marks the selected feed item", () =>
    Effect.gen(function* () {
      const root = yield* mountRows(400, [rows.completed], rows.completed);
      const selected = root.querySelector<HTMLElement>(
        '[data-testid="activity-list-item-selected"]'
      );

      if (selected === null) throw new Error("Expected the selected item");
      expect(selected.getAttribute("aria-pressed")).toBe("true");
      expect(getComputedStyle(selected).outlineStyle).toBe("solid");
    })
  );
});
