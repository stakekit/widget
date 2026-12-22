import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { SwitchCases } from "../../src/ui/components/choices.cases.ts";
import { MeterCases } from "../../src/ui/components/meter.cases.ts";
import { TabsCases } from "../../src/ui/components/tabs.cases.ts";
import {
  ChipGroupCases,
  SegmentedControlCases,
} from "../../src/ui/components/toggles.cases.ts";
import { emulateMediaFeature } from "../support/emulated-media.ts";
import { defaultTheme, mountCase, mountView } from "../support/mount-view.ts";

/**
 * Under forced colors the browser replaces every color and drops shadows, so
 * a state drawn with them alone would not show. These read what each part
 * paints in the user's own colors.
 */
beforeEach(() => emulateMediaFeature("forced-colors", "active"));
afterEach(() => emulateMediaFeature("forced-colors", ""));

/** The user's own colors, as computed styles read them. */
const systemColors = Effect.gen(function* () {
  const root = yield* mountView((h) =>
    h.div.children(
      ...["Canvas", "CanvasText", "Highlight", "HighlightText"].map((name) =>
        h.span
          .attr("style", `forced-color-adjust: none; color: ${name}`)
          .children(name)
      )
    )
  );
  const colors = new Map(
    [...root.querySelectorAll("span")].map((span) => [
      span.textContent,
      getComputedStyle(span).color,
    ])
  );
  const of = (name: string) => colors.get(name) ?? "";
  return {
    canvas: of("Canvas"),
    text: of("CanvasText"),
    highlight: of("Highlight"),
    onHighlight: of("HighlightText"),
  };
});

const found = (element: Element | null | undefined) => {
  if (!element) throw new Error("Expected the part to be drawn");
  return element;
};

const fillOf = (element: Element | null | undefined) =>
  getComputedStyle(found(element)).backgroundColor;

const colorOf = (element: Element | null | undefined) =>
  getComputedStyle(found(element)).color;

describe("Under forced colors", () => {
  it.live("a switch shows its edge, and on apart from off", () =>
    Effect.gen(function* () {
      const system = yield* systemColors;
      const look = (root: Element) => {
        const track = root.querySelector('[role="switch"]');
        const { borderTopColor, borderTopStyle } = getComputedStyle(
          found(track)
        );
        return {
          edge: [borderTopStyle, borderTopColor],
          track: fillOf(track),
          thumb: fillOf(track?.firstElementChild),
        };
      };

      expect(look(yield* mountCase(SwitchCases.off))).toEqual({
        edge: ["solid", system.text],
        track: system.canvas,
        thumb: system.text,
      });
      expect(look(yield* mountCase(SwitchCases.on))).toEqual({
        edge: ["solid", system.text],
        track: system.highlight,
        thumb: system.onHighlight,
      });
    })
  );

  it.live("a switch keeps its thumb inside its track", () =>
    Effect.gen(function* () {
      for (const switchCase of [SwitchCases.off, SwitchCases.on]) {
        const track = found(
          (yield* mountCase(switchCase)).querySelector('[role="switch"]')
        );
        const outer = track.getBoundingClientRect();
        const inner = found(track.firstElementChild).getBoundingClientRect();
        expect(inner.left).toBeGreaterThan(outer.left);
        expect(inner.right).toBeLessThan(outer.right);
        expect(inner.top - outer.top).toBeCloseTo(outer.bottom - inner.bottom);
      }
    })
  );

  it.live.each(["underline", "pill", "tint"] as const)(
    "the %s tabs mark the selected tab",
    (indicator) =>
      Effect.gen(function* () {
        const system = yield* systemColors;
        const root = yield* mountCase(TabsCases[indicator]);
        const list = root.querySelector('[role="tablist"]');
        const selected = list?.querySelector('[aria-selected="true"]');
        const others = [
          ...found(list).querySelectorAll('[aria-selected="false"]'),
        ];

        expect([fillOf(selected), colorOf(selected)]).toEqual([
          system.highlight,
          system.onHighlight,
        ]);
        for (const tab of others) {
          expect(fillOf(tab)).not.toBe(system.highlight);
          expect(colorOf(tab)).not.toBe(system.onHighlight);
        }
      })
  );

  it.live.each([
    ["segment", SegmentedControlCases.periods, "underline"],
    ["segment", SegmentedControlCases.periods, "pill"],
    ["chip", ChipGroupCases.filters, "underline"],
  ] as const)(
    "a chosen %s stands out from the others",
    ([, toggles, tabsIndicator]) =>
      Effect.gen(function* () {
        const system = yield* systemColors;
        const root = yield* mountCase(toggles, {
          presentation: { ...defaultTheme.presentation, tabsIndicator },
        });
        const [chosen, ...others] = [
          ...root.querySelectorAll('[aria-pressed="true"]'),
          ...root.querySelectorAll('[aria-pressed="false"]'),
        ];

        expect([fillOf(chosen), colorOf(chosen)]).toEqual([
          system.highlight,
          system.onHighlight,
        ]);
        for (const other of others) {
          expect(fillOf(other)).not.toBe(system.highlight);
          expect(colorOf(other)).not.toBe(system.onHighlight);
        }
      })
  );

  it.live.each([
    ["default", 1],
    ["tones", 4],
    ["compact", 1],
    ["withMarker", 1],
  ] as const)("a %s meter shows how far its track fills", ([name, count]) =>
    Effect.gen(function* () {
      const system = yield* systemColors;
      const root = yield* mountCase(MeterCases[name]);
      const meters = [...root.querySelectorAll('[role="meter"]')];
      expect(meters).toHaveLength(count);
      for (const meter of meters) {
        const track = found(meter.querySelector("div:has(> div:empty)"));
        const { outlineColor, outlineStyle } = getComputedStyle(track);
        expect(fillOf(track.firstElementChild)).toBe(system.highlight);
        expect(fillOf(track)).toBe(system.canvas);
        expect([outlineStyle, outlineColor]).toEqual(["solid", system.text]);
      }
      if (name === "withMarker") {
        const marker = root.querySelector(
          '[role="meter"] [aria-hidden="true"]:empty'
        );
        expect(fillOf(marker)).toBe(system.text);
      }
    })
  );
});
