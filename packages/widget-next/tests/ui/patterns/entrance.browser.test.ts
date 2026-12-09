import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { cdp } from "vitest/browser";

import { EntranceCases } from "../../../src/ui/patterns/entrance.cases.ts";
import { mountCase } from "../../support/mount-view.ts";

const step = <A>(f: () => Promise<A>) => Effect.promise(f);

const emulateReducedMotion = (value: "reduce" | "") =>
  cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value }],
  });

/** The entering content's opacity, after mounting. */
const opacityOf = (root: Element) => {
  const card = root.querySelector("h2")?.parentElement?.parentElement;
  return card ? getComputedStyle(card).opacity : "";
};

afterEach(() => emulateReducedMotion(""));

describe("Entrance", () => {
  it.live("drops in and reports once in place", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(EntranceCases.later);
      expect(root.textContent).toContain("Entering");
      expect(Number(opacityOf(root))).toBeLessThan(1);

      yield* step(() =>
        expect.poll(() => root.textContent).toContain("Entered")
      );
      expect(opacityOf(root)).toBe("1");
    })
  );

  it.live("is in place at once when still", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(EntranceCases.still);
      expect(opacityOf(root)).toBe("1");
      yield* step(() =>
        expect.poll(() => root.textContent).toContain("Entered")
      );
    })
  );

  it.live(
    "waits for nothing under reduced motion, even on the first mount",
    () =>
      Effect.gen(function* () {
        yield* step(() => emulateReducedMotion("reduce"));
        const root = yield* mountCase(EntranceCases.first);
        yield* step(() =>
          expect
            .poll(() => root.textContent, { timeout: 300 })
            .toContain("Entered")
        );
        expect(opacityOf(root)).toBe("1");
      })
  );
});
