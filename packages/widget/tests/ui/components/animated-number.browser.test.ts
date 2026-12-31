import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import { AnimatedNumberCases } from "../../../src/ui/components/animated-number.cases.ts";
import { emulateMediaFeature } from "../../support/emulated-media.ts";
import { byRole, mountCase } from "../../support/mount-view.ts";

const nextFrame = Effect.promise(() => {
  const { promise, resolve } = Promise.withResolvers<void>();
  requestAnimationFrame(() => resolve());
  return promise;
});

/** The painted figure, which counts; its final value is read separately. */
const figureOf = (root: Element) => {
  const painted = root.querySelector("[aria-hidden='true']");
  if (painted === null) throw new Error("Expected the painted figure");
  return painted;
};

const emulateReducedMotion = (value: "reduce" | "") =>
  Effect.promise(() => emulateMediaFeature("prefers-reduced-motion", value));

/** The figures painted over `frames` frames after choosing the next yield. */
const countAfterNextYield = (frames: number) =>
  Effect.scoped(
    Effect.gen(function* () {
      const root = yield* mountCase(AnimatedNumberCases.percent);
      yield* Effect.promise(() =>
        userEvent.click(byRole(root, "button", "Next yield"))
      );
      const shown = new Set<string>();
      for (let frame = 0; frame < frames; frame++) {
        yield* nextFrame;
        shown.add(figureOf(root).textContent);
      }
      return shown;
    })
  );

describe("AnimatedNumber", () => {
  it.effect("counts only the digits: the suffix stays one element", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(AnimatedNumberCases.percent);
      const suffix = figureOf(root).lastElementChild;
      expect(suffix?.textContent).toBe("%");

      yield* Effect.promise(() =>
        userEvent.click(byRole(root, "button", "Next yield"))
      );
      const steps = new Set<string>();
      for (let frame = 0; frame < 20; frame++) {
        yield* nextFrame;
        steps.add(figureOf(root).textContent);
        expect(figureOf(root).lastElementChild).toBe(suffix);
        expect(suffix?.childNodes).toHaveLength(1);
      }
      expect(steps.size).toBeGreaterThan(2);
      yield* Effect.promise(() =>
        expect.poll(() => figureOf(root).textContent).toBe("12.50%")
      );
    })
  );

  it.effect("shows the new value at once under reduced motion", () =>
    Effect.gen(function* () {
      const animated = yield* countAfterNextYield(3);
      const reduced = yield* emulateReducedMotion("reduce").pipe(
        Effect.andThen(countAfterNextYield(3)),
        Effect.ensuring(emulateReducedMotion(""))
      );

      expect([...animated]).not.toEqual(["12.50%"]);
      expect([...reduced]).toEqual(["12.50%"]);
    })
  );
});
