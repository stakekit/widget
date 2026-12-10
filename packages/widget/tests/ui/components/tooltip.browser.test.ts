import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import { TooltipCases } from "../../../src/ui/components/tooltip.cases.ts";
import {
  focusedElement,
  mountOverlayCase,
  step,
} from "../../support/overlay-stage.ts";

const hint = (shadow: ShadowRoot) =>
  [...shadow.querySelectorAll("[popover]")].find((element) =>
    element.matches(":popover-open")
  );

describe("Tooltip", () => {
  it.live("opens on keyboard focus and closes on Escape, focus kept", () =>
    Effect.gen(function* () {
      const { shadow, stack } = yield* mountOverlayCase(TooltipCases.closed);
      const trigger = shadow.querySelector("[data-testid=trigger]");

      yield* step(() => userEvent.tab());
      expect(focusedElement()).toBe(trigger);
      yield* step(() =>
        expect.poll(() => hint(shadow)?.textContent).toBe("Copy address")
      );
      expect(stack.isOpen()).toBe(true);

      yield* step(() => userEvent.keyboard("{Escape}"));
      yield* step(() => expect.poll(() => hint(shadow)).toBeUndefined());
      expect(stack.isOpen()).toBe(false);
      expect(focusedElement()).toBe(trigger);
    })
  );

  it.live("opens on hover and closes as the pointer leaves", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(TooltipCases.closed);
      const trigger = shadow.querySelector("[data-testid=trigger]");
      if (!(trigger instanceof HTMLElement)) throw new Error("No trigger");

      yield* step(() => userEvent.hover(trigger));
      yield* step(() =>
        expect.poll(() => hint(shadow)?.textContent).toBe("Copy address")
      );
      yield* step(() => userEvent.unhover(trigger));
      yield* step(() => expect.poll(() => hint(shadow)).toBeUndefined());
    })
  );
});
