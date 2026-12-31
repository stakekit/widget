import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { TabsCases } from "../../../src/ui/components/tabs.cases.ts";
import { mountCase } from "../../support/mount-view.ts";

describe("Tabs", () => {
  it.effect.each(["underline", "pill", "tint"] as const)(
    "places the %s indicator under the selected tab",
    (name) =>
      Effect.gen(function* () {
        const root = yield* mountCase(TabsCases[name]);
        const selected = root.querySelector<HTMLElement>(
          '[role="tab"][aria-selected="true"]'
        );
        const indicator = root.querySelector<HTMLElement>(
          '[role="tablist"] > span[aria-hidden="true"]'
        );
        if (selected === null || indicator === null) throw new Error("No tabs");

        yield* Effect.promise(() =>
          expect
            .poll(() => indicator.getBoundingClientRect().left)
            .toBeCloseTo(selected.getBoundingClientRect().left, 0)
        );
        expect(indicator.getBoundingClientRect().width).toBeCloseTo(
          selected.getBoundingClientRect().width,
          0
        );
      })
  );

  it.effect("fades the end of a row that hides tabs", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(TabsCases.scrollsAcross);
      const list = root.querySelector('[role="tablist"]');

      yield* Effect.promise(() =>
        expect
          .poll(() => list?.getAttribute("data-hidden-edges"))
          .not.toBe("none")
      );
    })
  );
});
