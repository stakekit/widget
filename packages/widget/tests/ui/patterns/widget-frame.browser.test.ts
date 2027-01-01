import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { page, userEvent } from "vitest/browser";

import {
  WidgetFrameCases,
  WidgetFrameMotionCases,
} from "../../../src/ui/patterns/widget-frame.cases.ts";
import { emulateMediaFeature } from "../../support/emulated-media.ts";
import { byRole, mountCase } from "../../support/mount-view.ts";

const step = <A>(f: () => Promise<A>) => Effect.promise(f);

const twoFrames = step(() => {
  const { promise, resolve } = Promise.withResolvers<void>();
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  return promise;
});

const emulateReducedMotion = (value: "reduce" | "") =>
  emulateMediaFeature("prefers-reduced-motion", value);

const frameOf = (root: Element) => {
  const frame = root.querySelector<HTMLElement>('[part="frame"]');
  if (frame === null) throw new Error("Expected the frame");
  return frame;
};

const heightOf = (element: Element) => element.getBoundingClientRect().height;

afterEach(async () => {
  await emulateReducedMotion("");
  await page.viewport(800, 900);
});

describe("WidgetFrame", () => {
  it.live("is the host's frame part, at the footer's copy", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(WidgetFrameCases.default);
      const frame = frameOf(root);

      expect(frame.hasAttribute("data-sk-frame")).toBe(true);
      expect(frame.textContent).toContain("Powered by StakeKit");
    })
  );

  it.live("grows open once ready, then reports it is revealed", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(WidgetFrameMotionCases.reveal);
      yield* twoFrames;
      expect(heightOf(frameOf(root))).toBe(0);
      expect(root.textContent).toContain("Not revealed");

      yield* step(() =>
        userEvent.click(byRole(root, "button", "Show the widget"))
      );
      yield* twoFrames;
      yield* twoFrames;
      const opening = heightOf(frameOf(root));
      yield* step(() =>
        expect
          .poll(() => root.textContent, { timeout: 3000 })
          .toContain("Revealed")
      );
      const open = heightOf(frameOf(root));

      expect(opening).toBeGreaterThan(0);
      expect(opening).toBeLessThan(open);
      expect(frameOf(root).style.height).toBe("");
    })
  );

  it.live("shows at its height and reveals at once under reduced motion", () =>
    Effect.gen(function* () {
      yield* step(() => emulateReducedMotion("reduce"));
      const root = yield* mountCase(WidgetFrameMotionCases.reveal);
      yield* twoFrames;
      expect(heightOf(frameOf(root))).toBeGreaterThan(0);

      yield* step(() =>
        userEvent.click(byRole(root, "button", "Show the widget"))
      );
      yield* step(() =>
        expect.poll(() => root.textContent).toContain("Revealed")
      );
    })
  );

  it.live("eases its height to the next page's, then fits its content", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(WidgetFrameMotionCases.pageChange);
      yield* twoFrames;
      const before = heightOf(frameOf(root));

      // Earn → Positions → Activity, the tallest.
      yield* step(() => userEvent.click(byRole(root, "button", "Next page")));
      yield* step(() => userEvent.click(byRole(root, "button", "Next page")));
      const heights = new Set<number>();
      for (let frame = 0; frame < 10; frame++) {
        yield* twoFrames;
        heights.add(Math.round(heightOf(frameOf(root))));
      }
      expect(frameOf(root).style.height).not.toBe("");

      yield* step(() =>
        expect
          .poll(() => frameOf(root).style.height, { timeout: 3000 })
          .toBe("")
      );
      const after = heightOf(frameOf(root));
      expect(after).toBeGreaterThan(before);
      expect(
        [...heights].some((height) => height > before && height < after)
      ).toBe(true);
    })
  );

  it.live("opens a wide frame in full where its parent centers it", () =>
    Effect.gen(function* () {
      yield* step(() => page.viewport(1200, 900));
      const root = yield* mountCase(WidgetFrameCases.wide);
      root.style.display = "flex";
      root.style.justifyContent = "center";
      const frame = frameOf(root);

      yield* step(() =>
        expect.poll(() => frame.getBoundingClientRect().width).toBe(1000)
      );
      yield* step(() =>
        expect.poll(() => frame.hasAttribute("data-sk-split")).toBe(true)
      );
    })
  );

  it.live("marks a split from the split container size up", () =>
    Effect.gen(function* () {
      yield* step(() => page.viewport(1200, 900));
      const root = yield* mountCase(WidgetFrameCases.wide);
      yield* twoFrames;
      expect(frameOf(root).hasAttribute("data-sk-split")).toBe(true);

      yield* step(() => page.viewport(700, 900));
      yield* step(() =>
        expect
          .poll(() => frameOf(root).hasAttribute("data-sk-split"))
          .toBe(false)
      );
    })
  );
});
