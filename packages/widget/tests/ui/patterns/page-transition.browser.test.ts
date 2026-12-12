import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import {
  PageTransitionCases,
  PaneTransitionCases,
} from "../../../src/ui/patterns/page-transition.cases.ts";
import { emulateMediaFeature } from "../../support/emulated-media.ts";
import { byRole, mountCase } from "../../support/mount-view.ts";

const step = <A>(f: () => Promise<A>) => Effect.promise(f);

const nextFrames = step(() => {
  const { promise, resolve } = Promise.withResolvers<void>();
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  return promise;
});

const emulateReducedMotion = (value: "reduce" | "") =>
  emulateMediaFeature("prefers-reduced-motion", value);

/** The pages present, by their headings, in document order. */
const pagesOf = (root: Element) =>
  [...root.querySelectorAll("h2")].map((heading) => heading.textContent);

const nextPage = (root: Element) =>
  step(() => userEvent.click(byRole(root, "button", "Next page")));

afterEach(() => emulateReducedMotion(""));

describe("PaneTransition", () => {
  it.live("updates automatic selections without leaving or entering", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(PaneTransitionCases.refresh);
      byRole(root, "button", "Next page").click();
      yield* nextFrames;
      expect(pagesOf(root)).toEqual(["Positions"]);
      expect(root.querySelector("[data-page]")?.getAnimations()).toEqual([]);
    })
  );

  it.live(
    "skips the first entrance and keeps the old pane until the latest destination can enter",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(PaneTransitionCases.navigation);
        const pane = root.querySelector("[data-page]");
        expect(pane?.getAnimations()).toEqual([]);
        const next = byRole(root, "button", "Next page");
        next.click();
        yield* nextFrames;
        expect(pagesOf(root)).toEqual(["Earn"]);
        expect(pane?.hasAttribute("inert")).toBe(true);
        next.click();
        yield* step(() =>
          expect.poll(() => pagesOf(root)).toEqual(["Activity"])
        );
        expect(root.querySelector("[data-leaving]")).toBeNull();
      })
  );
});

describe("PageTransition", () => {
  it.live("keeps the leaving page, inert, until its exit ends", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(PageTransitionCases.rise);
      yield* nextPage(root);
      yield* nextFrames;

      expect(pagesOf(root)).toEqual(["Earn", "Positions"]);
      const leaving = root.querySelector("[data-leaving]");
      expect(leaving?.hasAttribute("inert")).toBe(true);
      expect(leaving?.getAttribute("data-page")).toBe("Earn");

      yield* step(() =>
        expect.poll(() => pagesOf(root)).toEqual(["Positions"])
      );
      expect(root.textContent).toContain("Exits: 1");
    })
  );

  it.live("in wait mode, shows the next page only once the last one left", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(PageTransitionCases.fadeAfterExit);
      yield* nextPage(root);
      yield* nextFrames;

      expect(pagesOf(root)).toEqual(["Earn"]);
      yield* step(() =>
        expect.poll(() => pagesOf(root)).toEqual(["Positions"])
      );
      expect(root.textContent).toContain("Exits: 1");
    })
  );

  it.live(
    "swaps in the next page in its final state under reduced motion",
    () =>
      Effect.gen(function* () {
        yield* step(() => emulateReducedMotion("reduce"));
        const root = yield* mountCase(PageTransitionCases.rise);
        yield* nextFrames;
        yield* nextPage(root);
        yield* nextFrames;

        expect(pagesOf(root)).toEqual(["Positions"]);
        const entering = root.querySelector("[data-page='Positions']");
        expect(entering && getComputedStyle(entering).opacity).toBe("1");
        // The exit is reported also when nothing moved.
        expect(root.textContent).toContain("Exits: 1");
      })
  );
});
