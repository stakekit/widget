import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect, type Scope } from "effect";

import { SkeletonCases } from "../../src/ui/components/button.cases.ts";
import { ModalCases } from "../../src/ui/components/modal.cases.ts";
import { StepsCases } from "../../src/ui/components/steps.cases.ts";
import { CompleteSummaryCases } from "../../src/ui/patterns/summaries.cases.ts";
import {
  frameMotion,
  motionEasingCss,
} from "../../src/ui/tokens/motion-timing.ts";
import { motion } from "../../src/ui/tokens/motion.stylex.ts";
import { emulateMediaFeature } from "../support/emulated-media.ts";
import { mountCase, mountView } from "../support/mount-view.ts";
import { mountOverlayCase, step } from "../support/overlay-stage.ts";

/**
 * CSS motion under reduced motion, part by part; the parts that move from
 * script have their own tests (`AnimatedNumber`, `AmountInput`, and in
 * `tests/ui/patterns`: `WidgetFrame`, `PageTransition`, `Entrance`).
 */
const emulateReducedMotion = (value: "reduce" | "") =>
  emulateMediaFeature("prefers-reduced-motion", value);

/** Runs `measure` with motion, then under reduced motion. */
const withAndWithoutMotion = <A>(
  measure: Effect.Effect<A, never, Scope.Scope>
) =>
  Effect.gen(function* () {
    const animated = yield* Effect.scoped(measure);
    yield* step(() => emulateReducedMotion("reduce"));
    const reduced = yield* Effect.scoped(measure);
    return { animated, reduced };
  });

afterEach(() => emulateReducedMotion(""));

describe("Motion timings", () => {
  it.live("match the motion tokens and the script timings", () =>
    Effect.gen(function* () {
      const keys = ["fast", "base", "slow"] as const;
      const root = yield* mountView((h) =>
        h.div.children(
          ...keys.map((key) =>
            h.div.attrs({
              "data-motion": key,
              style: `transition-duration:${motion[key]};transition-timing-function:${motion.easing}`,
            })
          )
        )
      );
      const timings = [...root.querySelectorAll("[data-motion]")].map(
        (element) => {
          const style = getComputedStyle(element);
          return {
            key: element.getAttribute("data-motion"),
            duration: style.transitionDuration,
            easing: style.transitionTimingFunction,
          };
        }
      );

      expect(timings).toEqual([
        { key: "fast", duration: "0.12s", easing: motionEasingCss },
        { key: "base", duration: "0.2s", easing: motionEasingCss },
        // The frame eases between pages at the `slow` duration.
        {
          key: "slow",
          duration: `${frameMotion.page / 1000}s`,
          easing: motionEasingCss,
        },
      ]);
    })
  );
});

describe("CSS motion under reduced motion", () => {
  it.live("keeps the skeleton's footprint but turns off its pulse", () =>
    Effect.gen(function* () {
      const measure = Effect.gen(function* () {
        const root = yield* mountCase(SkeletonCases.line);
        const line = root.firstElementChild;
        if (!line) return null;
        const paint = getComputedStyle(line, "::before");
        return {
          duration: paint.animationDuration,
          height: line.getBoundingClientRect().height,
          visible:
            Number.parseFloat(paint.height) > 0 &&
            paint.backgroundColor !== "rgba(0, 0, 0, 0)",
        };
      });
      const { animated, reduced } = yield* withAndWithoutMotion(measure);
      expect(animated?.visible).toBe(true);
      expect(animated?.duration).not.toBe("0s");
      expect(reduced).toEqual({ ...animated, duration: "0s" });
    })
  );

  it.live("Modal opens without animating", () =>
    Effect.gen(function* () {
      const popupMotion = Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(ModalCases.open);
        yield* step(() =>
          expect
            .poll(() => shadow.querySelector('[role="dialog"]'))
            .not.toBeNull()
        );
        const popup = shadow.querySelector('[role="dialog"]');
        return popup ? getComputedStyle(popup).transitionDuration : "";
      });

      const { animated, reduced } = yield* withAndWithoutMotion(popupMotion);

      expect(animated).not.toBe("0s");
      expect(reduced).toBe("0s");
    })
  );

  it.live(
    "Steps hold the signing halo, the arc and the connector fill still",
    () =>
      Effect.gen(function* () {
        const part = (root: Element, name: string) => {
          const element = root.querySelector(`[data-step-part="${name}"]`);
          if (element === null) throw new Error(`Expected the step's ${name}`);
          return getComputedStyle(element);
        };
        const stepMotion = Effect.gen(function* () {
          const signing = yield* mountCase(StepsCases.signing);
          const sending = yield* mountCase(StepsCases.inProgress);
          const halo = part(signing, "halo");
          const arc = part(sending, "arc");
          const fill = part(sending, "connector-fill");
          return {
            arc: { duration: arc.animationDuration, name: arc.animationName },
            fill: fill.transitionDuration,
            halo: {
              duration: halo.animationDuration,
              name: halo.animationName,
              opacity: halo.opacity,
            },
          };
        });

        const { animated, reduced } = yield* withAndWithoutMotion(stepMotion);

        expect(animated.halo.name).not.toBe("none");
        expect(animated.halo.duration).not.toBe("0s");
        expect(animated.arc.name).not.toBe("none");
        expect(animated.arc.duration).not.toBe("0s");
        expect(animated.fill).not.toBe("0s");

        expect(reduced.halo.duration).toBe("0s");
        expect(reduced.arc.duration).toBe("0s");
        expect(reduced.fill).toBe("0s");
        // Held still, the halo rests as a visible ring.
        expect(Number(reduced.halo.opacity)).toBeGreaterThan(0);
      })
  );

  it.live(
    "CompleteSummary shows its mark and check at once, without the success beat",
    () =>
      Effect.gen(function* () {
        const byTestId = (root: Element, testId: string) => {
          const element = root.querySelector(`[data-testid="${testId}"]`);
          if (element === null) throw new Error(`Expected ${testId}`);
          return element;
        };
        const markMotion = Effect.gen(function* () {
          const root = yield* mountCase(CompleteSummaryCases.titleOnly);
          const mark = byTestId(root, "complete-mark");
          const check = mark.querySelector("svg")?.parentElement;
          return {
            entrance: getComputedStyle(mark).animationDuration,
            draw: check ? getComputedStyle(check).animationDuration : "",
            beat: getComputedStyle(byTestId(root, "complete-mark-beat"))
              .animationDuration,
          };
        });

        const { animated, reduced } = yield* withAndWithoutMotion(markMotion);

        expect(animated.entrance).not.toBe("0s");
        expect(animated.draw).not.toBe("0s");
        expect(animated.draw).not.toBe("");
        expect(animated.beat).not.toBe("0s");
        expect(reduced).toEqual({ entrance: "0s", draw: "0s", beat: "0s" });
      })
  );
});
