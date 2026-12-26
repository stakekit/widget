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
  it.live("follows a keyboard activation to the latest destination", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(PaneTransitionCases.navigation);
      const next = byRole(root, "button", "Next page");
      byRole(root, "button", "Continue").focus();
      yield* step(() => userEvent.keyboard("{Enter}"));
      next.click();
      yield* step(() =>
        expect
          .poll(() => root.querySelector("h2:focus")?.textContent)
          .toBe("Activity")
      );
      yield* step(() => userEvent.tab());
      expect(byRole(root, "button", "Continue").matches(":focus")).toBe(true);
    })
  );

  it.live("follows an activation that sends no key, as a screen reader's", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(PaneTransitionCases.navigation);
      byRole(root, "button", "Continue").click();
      yield* step(() =>
        expect
          .poll(() => root.querySelector("h2:focus")?.textContent)
          .toBe("Positions")
      );
    })
  );

  it.live(
    "keeps a keyboard user's place when the page moves on by itself",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(PaneTransitionCases.navigation);
        byRole(root, "button", "Continue").focus();
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() =>
          expect
            .poll(() => root.querySelector("h2:focus")?.textContent)
            .toBe("Positions")
        );
        // Pressed by a script, so nothing the user did moves the page.
        byRole(root, "button", "Next page").click();
        yield* step(() =>
          expect
            .poll(() => root.querySelector("h2:focus")?.textContent)
            .toBe("Activity")
        );
      })
  );

  it.live(
    "leaves focus in a stable pane, even when it moves during the exit",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(PaneTransitionCases.navigation);
        const next = byRole(root, "button", "Next page");
        byRole(root, "button", "Continue").focus();
        yield* step(() => userEvent.keyboard("{Enter}"));
        next.focus();
        yield* step(() =>
          expect.poll(() => pagesOf(root)).toEqual(["Positions"])
        );
        expect(next.matches(":focus")).toBe(true);
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() =>
          expect.poll(() => pagesOf(root)).toEqual(["Activity"])
        );
        expect(next.matches(":focus")).toBe(true);
      })
  );

  it.live("lets a host take focus before the destination arrives", () =>
    Effect.gen(function* () {
      const hostButton = yield* Effect.acquireRelease(
        Effect.sync(() =>
          document.body.appendChild(document.createElement("button"))
        ),
        (button) => Effect.sync(() => button.remove())
      );
      hostButton.focus();
      const root = yield* mountCase(PaneTransitionCases.navigation);
      expect(document.activeElement).toBe(hostButton);
      byRole(root, "button", "Continue").focus();
      yield* step(() => userEvent.keyboard("{Enter}"));
      hostButton.focus();
      yield* step(() =>
        expect.poll(() => pagesOf(root)).toEqual(["Positions"])
      );
      expect(document.activeElement).toBe(hostButton);
    })
  );

  it.live(
    "does not move focus into the pane on a pointer press or automatic update",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(PaneTransitionCases.refresh);
        byRole(root, "button", "Continue").focus();
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() =>
          expect.poll(() => pagesOf(root)).toEqual(["Positions"])
        );
        expect(root.matches(":focus-within")).toBe(false);
        const manual = yield* mountCase(PaneTransitionCases.navigation);
        yield* step(() =>
          userEvent.click(byRole(manual, "button", "Continue"))
        );
        yield* step(() =>
          expect.poll(() => pagesOf(manual)).toEqual(["Positions"])
        );
        expect(manual.matches(":focus-within")).toBe(false);
      })
  );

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
  it.live("moves keyboard focus to the new heading without motion", () =>
    Effect.gen(function* () {
      yield* step(() => emulateReducedMotion("reduce"));
      const root = yield* mountCase(PageTransitionCases.fadeAfterExit);
      yield* nextFrames;
      expect(root.matches(":focus-within")).toBe(false);
      byRole(root, "button", "Continue").focus();
      yield* step(() => userEvent.keyboard(" "));
      yield* step(() =>
        expect
          .poll(() => root.querySelector("h2:focus")?.textContent)
          .toBe("Positions")
      );
    })
  );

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
