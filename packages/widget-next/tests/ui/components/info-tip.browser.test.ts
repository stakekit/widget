import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { page, userEvent } from "vitest/browser";

import { InfoTipCases } from "../../../src/ui/components/info-tip.cases.ts";
import {
  focusedElement,
  mountOverlayCase,
  step,
} from "../../support/overlay-stage.ts";

const tip = (shadow: ShadowRoot) =>
  shadow.querySelector<HTMLElement>('[role="dialog"]');

const shown = (shadow: ShadowRoot) => tip(shadow)?.checkVisibility() === true;

describe("InfoTip", () => {
  it.live(
    "opens on keyboard focus, keeps focus on its button and closes on Escape",
    () =>
      Effect.gen(function* () {
        const { shadow, stack } = yield* mountOverlayCase(InfoTipCases.closed);
        const button = shadow.querySelector<HTMLElement>(
          '[aria-label="About the reward rate"]'
        );

        yield* step(() => userEvent.tab());
        expect(focusedElement()).toBe(button);
        yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
        expect(focusedElement()).toBe(button);
        const described = button?.getAttribute("aria-describedby");
        expect(described).not.toBeNull();
        expect(shadow.getElementById(described ?? "")?.textContent).toBe(
          "The yearly rate, compounded as rewards are restaked."
        );
        expect(stack.isOpen()).toBe(true);

        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => tip(shadow)).toBeNull());
        expect(focusedElement()).toBe(button);
        expect(stack.isOpen()).toBe(false);
      })
  );

  it.live("opens on a press and closes on a press outside", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(InfoTipCases.closed);
      const button = shadow.querySelector<HTMLElement>(
        '[aria-label="About the reward rate"]'
      );
      if (button === null) throw new Error("No info button");

      yield* step(() => userEvent.click(button));
      yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
      yield* step(() =>
        page
          .elementLocator(document.body)
          .click({ position: { x: 700, y: 800 } })
      );
      yield* step(() => expect.poll(() => tip(shadow)).toBeNull());
    })
  );

  it.live("sends its action", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(InfoTipCases.withAction);
      yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
      const action = [...shadow.querySelectorAll("button")].find((element) =>
        element.textContent?.includes("Methodology")
      );
      if (action === undefined) throw new Error("No action");

      yield* step(() => userEvent.click(action));
      yield* step(() =>
        expect
          .poll(
            () => shadow.querySelector("[data-testid=pressed]")?.textContent
          )
          .toBe("methodology")
      );
    })
  );
});
