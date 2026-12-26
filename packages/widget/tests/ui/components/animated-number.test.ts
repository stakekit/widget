import { layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import {
  HtmlLocator,
  HtmlPlay,
  TestAnimationFrames,
  TestMediaQueries,
} from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { expect } from "vitest";

import { AnimatedNumberCases } from "../../../src/ui/components/animated-number.cases.ts";

/** The painted figure, which counts; its final value is read separately. */
const painted = Locator.attr("aria-hidden", "true");
const nextYield = HtmlLocator.role("button", { name: "Next yield" });

/** The figure each of `frames` frames of 100 ms paints. */
const paintedFrames = (
  play: Readonly<{ root: { get: (locator: Locator.Locator) => Locator.Node } }>,
  frames: number
) =>
  Effect.gen(function* () {
    const shown: Array<string> = [];
    for (let frame = 0; frame < frames; frame++) {
      yield* TestAnimationFrames.fire(100);
      yield* TestHost.settle;
      shown.push(Locator.textOf(play.root.get(painted)).trim());
    }
    return shown;
  });

const testLayer = Layer.mergeAll(
  TestHost.layer(),
  TestAnimationFrames.layer,
  TestMediaQueries.layer
);

layer(testLayer, { buildPerTest: true })("AnimatedNumber", (it) => {
  it.effect("shows its value at once, then counts to each new value", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AnimatedNumberCases.percent);
      yield* play.expect(painted).toHaveText("4.21%");

      yield* play.click(nextYield);
      const shown = yield* paintedFrames(play, 8);

      expect(shown.at(-1)).toBe("12.50%");
      const between = shown.slice(0, -1);
      expect(between.every((text) => text !== "12.50%")).toBe(true);
      // Eased out: it covers more ground in its first frames than its last.
      const figures = shown.map((text) => Number.parseFloat(text));
      expect(figures[1]! - figures[0]!).toBeGreaterThan(
        figures[6]! - figures[5]!
      );
    })
  );

  it.effect("never replays a count on returning to the screen", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AnimatedNumberCases.percent);
      yield* play.click(nextYield);
      yield* paintedFrames(play, 8);

      yield* play.click(HtmlLocator.role("button", { name: "Leave" }));
      yield* play.click(HtmlLocator.role("button", { name: "Return" }));
      yield* play.expect(painted).toHaveText("12.50%");
      const shown = yield* paintedFrames(play, 3);
      expect(shown).toEqual(["12.50%", "12.50%", "12.50%"]);
    })
  );

  it.effect("reads only the final value to assistive technology", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AnimatedNumberCases.currency);

      yield* play.click(nextYield);
      yield* TestAnimationFrames.fire(100);
      yield* TestHost.settle;
      expect(Locator.textOf(play.root.get(painted))).not.toBe("$980.15");
      yield* play
        .expect(Locator.text("$980.15", { exact: true }))
        .toHaveCount(1);
    })
  );

  it.effect("shows the new value at once under reduced motion", () =>
    Effect.gen(function* () {
      yield* TestMediaQueries.set("(prefers-reduced-motion: reduce)", true);
      const play = yield* HtmlPlay.fromCase(AnimatedNumberCases.percent);
      yield* TestHost.settle;

      yield* play.click(nextYield);
      yield* play.expect(painted).toHaveText("12.50%");
    })
  );

  it.effect("finishes a count at once when motion turns reduced", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.fromCase(AnimatedNumberCases.percent);

      yield* play.click(nextYield);
      yield* TestAnimationFrames.fire(100);
      yield* TestMediaQueries.set("(prefers-reduced-motion: reduce)", true);
      yield* TestHost.settle;
      yield* TestAnimationFrames.fire(16);
      yield* TestHost.settle;
      yield* play.expect(painted).toHaveText("12.50%");
    })
  );
});
