import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { AmountInputCases } from "../../../src/ui/components/amount-input.cases.ts";
import { motionEasingPoints } from "../../../src/ui/tokens/motion-timing.ts";
import { mountCase } from "../../support/mount-view.ts";

describe("Motion timing", () => {
  it.effect("eases script-driven motion on the motion.easing token", () =>
    Effect.gen(function* () {
      // An invalid amount's shake is timed by `motion.easing`.
      const root = yield* mountCase(AmountInputCases.invalid);
      const shaking = root.querySelector("input")?.parentElement;
      if (shaking == null) throw new Error("No amount input");

      expect(getComputedStyle(shaking).animationTimingFunction).toBe(
        `cubic-bezier(${motionEasingPoints.join(", ")})`
      );
    })
  );
});
