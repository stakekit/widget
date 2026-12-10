import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import { ScrollAreaCases } from "../../../src/ui/components/scroll-area.cases.ts";
import { mountCase } from "../../support/mount-view.ts";
import { focusedElement, step } from "../../support/overlay-stage.ts";

const region = (root: Element, name: string) => {
  const element = root.querySelector<HTMLElement>(
    `[role="region"][aria-label="${name}"]`
  );
  if (element === null) throw new Error(`No ${name} region`);
  return element;
};

describe("ScrollArea", () => {
  it.live("is a Tab stop the arrow keys scroll once it overflows", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(ScrollAreaCases.overflows);
      const terms = region(root, "Terms");
      yield* step(() =>
        expect.poll(() => terms.getAttribute("tabindex")).toBe("0")
      );
      expect(terms.clientHeight).toBe(200);

      yield* step(() => userEvent.tab());
      expect(focusedElement()).toBe(terms);
      yield* step(() => userEvent.keyboard("{ArrowDown}{ArrowDown}"));
      yield* step(() => expect.poll(() => terms.scrollTop).toBeGreaterThan(0));
    })
  );

  it.live("takes its content's height and no Tab stop while it fits", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(ScrollAreaCases.fits);
      const summary = region(root, "Summary");

      yield* step(() =>
        expect.poll(() => summary.getAttribute("tabindex")).toBe("-1")
      );
      expect(summary.scrollHeight).toBe(summary.clientHeight);
    })
  );

  it.live("scrolls its own content, not the page, on PageDown", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(ScrollAreaCases.overflows);
      // The page is taller than the viewport: a key that reached it would
      // scroll the window.
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const tall = document.createElement("div");
          tall.style.height = "300vh";
          document.body.append(tall);
          return tall;
        }),
        (tall) => Effect.sync(() => tall.remove())
      );
      const terms = region(root, "Terms");
      yield* step(() =>
        expect.poll(() => terms.getAttribute("tabindex")).toBe("0")
      );

      yield* step(() => userEvent.tab());
      expect(focusedElement()).toBe(terms);
      yield* step(() => userEvent.keyboard("{PageDown}"));

      yield* step(() => expect.poll(() => terms.scrollTop).toBeGreaterThan(0));
      expect(window.scrollY).toBe(0);
    })
  );
});
