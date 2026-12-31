/**
 * What a wheel over a scrolling pane does to the page around it, for both
 * parts that take `scrollPaneStyles`.
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import { ScrollAreaCases } from "../../../src/ui/components/scroll-area.cases.ts";
import { VirtualListCases } from "../../../src/ui/components/virtual-list.cases.ts";
import { settles } from "../../support/list-rows.ts";
import { mountCase } from "../../support/mount-view.ts";
import { step } from "../../support/overlay-stage.ts";

type PaneCase = Readonly<{
  sample: Parameters<typeof mountCase>[0];
  label: string;
}>;

/** The Case's pane, at rest, at the top of a page taller than the viewport. */
const paneOnTallPage = ({ sample, label }: PaneCase) =>
  Effect.gen(function* () {
    document.body.style.paddingBottom = "300vh";
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        window.scrollTo(0, 0);
        document.body.removeAttribute("style");
      })
    );
    const root = yield* mountCase(sample);
    const pane = root.querySelector(`[role="region"][aria-label="${label}"]`);
    if (pane === null) throw new Error(`No ${label} region`);
    yield* step(() => settles(pane));
    return pane;
  });

const wheelDown = (pane: Element) =>
  step(() => userEvent.wheel(pane, { delta: { y: 120 } }));

describe.each([
  {
    part: "ScrollArea",
    fits: { sample: ScrollAreaCases.fits, label: "Summary" },
    overflows: { sample: ScrollAreaCases.overflows, label: "Terms" },
  },
  {
    part: "VirtualList",
    fits: { sample: VirtualListCases.loadingMore, label: "Activity" },
    overflows: { sample: VirtualListCases.items, label: "Validators" },
  },
])("The wheel over a $part", ({ fits, overflows }) => {
  it.live("scrolls the page while its content fits", () =>
    Effect.gen(function* () {
      const pane = yield* paneOnTallPage(fits);
      expect(pane.scrollHeight).toBe(pane.clientHeight);

      yield* wheelDown(pane);

      yield* step(() => expect.poll(() => window.scrollY).toBeGreaterThan(0));
    })
  );

  it.live("leaves the page where it is once its content is at its end", () =>
    Effect.gen(function* () {
      const pane = yield* paneOnTallPage(overflows);
      pane.scrollTop = pane.scrollHeight;
      yield* step(() => settles(pane));
      const below = pane.scrollHeight - pane.clientHeight - pane.scrollTop;
      expect(pane.scrollTop).toBeGreaterThan(0);
      expect(below).toBeLessThan(1);

      yield* wheelDown(pane);

      yield* Effect.sleep("300 millis");
      expect(window.scrollY).toBe(0);
    })
  );
});
