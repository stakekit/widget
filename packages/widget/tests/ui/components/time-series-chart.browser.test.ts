import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { cdp, userEvent } from "vitest/browser";

import { TimeSeriesChartCases } from "../../../src/ui/components/time-series-chart.cases.ts";
import { mountCase } from "../../support/mount-view.ts";
import { step } from "../../support/overlay-stage.ts";

const plot = (root: Element) =>
  root.querySelector<SVGSVGElement>("[data-testid=time-series-plot]");

/** Taps an element's center with a finger. */
const tap = async (element: Element) => {
  const box = element.getBoundingClientRect();
  await cdp().send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  await cdp().send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
};

describe("TimeSeriesChart", () => {
  it.live("draws the line across its width, inside its fixed height", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(TimeSeriesChartCases.history);
      const chart = root.querySelector<HTMLElement>('[role="group"]');
      expect(chart?.getAttribute("aria-label")).toBe("Reward rate history");
      // Shown only once its value labels are measured and placed.
      yield* step(() =>
        expect
          .poll(() => plot(root)?.checkVisibility({ visibilityProperty: true }))
          .toBe(true)
      );

      expect(chart?.getBoundingClientRect().height).toBe(160);
      const line = root.querySelector("[data-testid=time-series-line]");
      const box = line?.getBoundingClientRect();
      const frame = plot(root)?.getBoundingClientRect();
      expect(box?.width).toBeGreaterThan((frame?.width ?? 0) * 0.7);
      expect(plot(root)?.textContent).toContain("Aug 8");
      expect(plot(root)?.textContent).toContain("1.72%");
      // Every label stays inside the drawing.
      for (const text of plot(root)?.querySelectorAll("text") ?? []) {
        const label = text.getBoundingClientRect();
        expect(label.left).toBeGreaterThanOrEqual((frame?.left ?? 0) - 1);
        expect(label.right).toBeLessThanOrEqual((frame?.right ?? 0) + 1);
      }
    })
  );

  it.live("shows the hovered point's value and time", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(TimeSeriesChartCases.history);
      yield* step(() => expect.poll(() => plot(root)).not.toBeNull());
      const frame = plot(root)?.parentElement;
      if (!(frame instanceof HTMLElement)) throw new Error("No plot frame");

      yield* step(() => userEvent.hover(frame, { position: { x: 4, y: 40 } }));
      yield* step(() =>
        expect
          .poll(
            () =>
              root.querySelector("[data-testid=time-series-hint]")?.textContent
          )
          .toMatch(/^1\.60%Day 1 of 90$/u)
      );
    })
  );

  it.live("closes a tapped point's hint once the finger lifts", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(TimeSeriesChartCases.history);
      yield* step(() => expect.poll(() => plot(root)).not.toBeNull());
      const slider = root.querySelector('[role="slider"]');
      if (slider === null) throw new Error("No plot frame");
      const touched: Array<string> = [];
      slider.addEventListener("pointerdown", (event) => {
        if (event instanceof PointerEvent) touched.push(event.pointerType);
      });

      yield* step(() => tap(slider));
      // The tap focuses the plot after the finger lifts.
      yield* step(() => expect.poll(() => slider.matches(":focus")).toBe(true));
      expect(touched).toEqual(["touch"]);
      yield* step(() =>
        expect
          .poll(() => root.querySelector("[data-testid=time-series-hint]"))
          .toBeNull()
      );
      expect(slider.getAttribute("aria-valuetext")).toBe("1.74%, Day 91 of 90");
    })
  );

  it.live("reads its points by keyboard, from the latest", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(TimeSeriesChartCases.history);
      yield* step(() => expect.poll(() => plot(root)).not.toBeNull());
      const slider = root.querySelector('[role="slider"]');
      const hint = () =>
        root.querySelector("[data-testid=time-series-hint]")?.textContent;
      const value = () => slider?.getAttribute("aria-valuetext");
      expect(slider?.getAttribute("aria-label")).toBe("Reward rate history");
      expect(value()).toBe("1.74%, Day 91 of 90");

      yield* step(() => userEvent.tab());
      expect(slider?.matches(":focus")).toBe(true);
      yield* step(() => expect.poll(hint).toBe("1.74%Day 91 of 90"));
      yield* step(() => userEvent.keyboard("{ArrowLeft}"));
      yield* step(() => expect.poll(value).toMatch(/, Day 88 of 90$/u));
      yield* step(() => userEvent.keyboard("{Home}"));
      yield* step(() => expect.poll(value).toBe("1.60%, Day 1 of 90"));
      yield* step(() => expect.poll(hint).toBe("1.60%Day 1 of 90"));

      yield* step(() => userEvent.tab());
      yield* step(() => expect.poll(hint).toBeUndefined());
    })
  );

  it.live(
    "leaves the metric without a plot-sized gap for a single sample",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(TimeSeriesChartCases.empty);
        expect(root.textContent).toContain("1.72%");
        expect(root.querySelector('[role="group"]')).toBeNull();
        expect(
          root.firstElementChild?.getBoundingClientRect().height
        ).toBeLessThan(160);
      })
  );

  it.live("keeps the drawing and its axes while refreshing", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(TimeSeriesChartCases.reloading);
      yield* step(() => expect.poll(() => plot(root)).not.toBeNull());
      yield* step(() =>
        expect
          .poll(() => plot(root)?.closest('[aria-busy="true"]'))
          .toBeTruthy()
      );
      expect(plot(root)?.textContent).toContain("Nov 6");
    })
  );

  it.live("keeps its height while loading, refreshing or captioned", () =>
    Effect.gen(function* () {
      for (const c of [
        TimeSeriesChartCases.loading,
        TimeSeriesChartCases.reloading,
        TimeSeriesChartCases.captioned,
      ]) {
        const root = yield* mountCase(c);
        const chart = root.querySelector('[aria-label="Reward rate history"]');
        expect(chart?.getBoundingClientRect().height).toBe(160);
      }
    })
  );
});
