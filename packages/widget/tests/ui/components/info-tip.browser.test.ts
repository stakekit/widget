import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { page, server, userEvent } from "vitest/browser";

import { InfoTipCases } from "../../../src/ui/components/info-tip.cases.ts";
import { emulateMediaFeature } from "../../support/emulated-media.ts";
import {
  focusedElement,
  mountOverlayCase,
  step,
} from "../../support/overlay-stage.ts";

const tip = (shadow: ShadowRoot) =>
  shadow.querySelector<HTMLElement>('[role="dialog"]');

const shown = (shadow: ShadowRoot) => tip(shadow)?.checkVisibility() === true;

const infoButton = (shadow: ShadowRoot) => {
  const button = shadow.querySelector<HTMLElement>(
    '[aria-label="About the reward rate"]'
  );
  if (button === null) throw new Error("No info button");
  return button;
};

/** The Case's label beside the button: pressing it focuses nothing. */
const label = (shadow: ShadowRoot) => {
  const text = [...shadow.querySelectorAll("p, span")].find(
    (element) => element.textContent === "Reward rate"
  );
  if (text === undefined) throw new Error("No label");
  return text;
};

const nextFrame = step(() => {
  const { promise, resolve } = Promise.withResolvers<void>();
  requestAnimationFrame(() => resolve());
  return promise;
});

// Whether focus opens the InfoTip hangs on `:focus-visible`, which the
// browser sets only from trusted input, so these press through Playwright.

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
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(true));

        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => tip(shadow)).toBeNull());
        expect(focusedElement()).toBe(button);
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(false));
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

  it.live.each(["", "reduce"] as const)(
    "closes on one Escape from the action inside it, focus back on its button (reduced motion: %o)",
    (motion) =>
      Effect.gen(function* () {
        yield* Effect.acquireRelease(
          step(() => emulateMediaFeature("prefers-reduced-motion", motion)),
          () => step(() => emulateMediaFeature("prefers-reduced-motion", ""))
        );
        const { shadow } = yield* mountOverlayCase(InfoTipCases.withAction);
        const button = shadow.querySelector<HTMLElement>(
          '[aria-label="About the risk rating"]'
        );
        yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
        yield* step(() => userEvent.tab());
        expect(focusedElement()).toBe(button);
        yield* step(() => userEvent.tab());
        expect(focusedElement()?.textContent).toBe("Methodology");

        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(focusedElement).toBe(button));
        yield* step(() => expect.poll(() => tip(shadow)).toBeNull());
        // Reopening would follow the focus return; give it time to show.
        yield* nextFrame;
        yield* nextFrame;
        expect(button?.getAttribute("aria-expanded")).toBe("false");
        expect(tip(shadow)).toBeNull();
      })
  );

  it.live(
    "stays open after the focus a press gives, and a second press closes it",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(InfoTipCases.closed);
        const button = infoButton(shadow);

        yield* step(() => userEvent.click(button));
        yield* nextFrame;

        // WebKit leaves a pressed button unfocused.
        if (server.browser === "chromium")
          expect(focusedElement()).toBe(button);
        yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
        expect(button.getAttribute("aria-expanded")).toBe("true");

        yield* step(() => userEvent.click(button));
        yield* step(() => expect.poll(() => tip(shadow)).toBeNull());
        expect(button.getAttribute("aria-expanded")).toBe("false");
      })
  );

  it.live("stays closed when a script returns focus to it after a press", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(InfoTipCases.closed);
      const button = infoButton(shadow);

      yield* step(() => userEvent.click(label(shadow)));
      button.focus();
      yield* nextFrame;
      yield* nextFrame;

      expect(focusedElement()).toBe(button);
      expect(button.getAttribute("aria-expanded")).toBe("false");
      expect(tip(shadow)).toBeNull();
    })
  );

  it.live("opens on keyboard focus after a press that never clicked", () =>
    Effect.gen(function* () {
      // A Tab stop before the widget, to Tab into the button from.
      const before = yield* Effect.acquireRelease(
        Effect.sync(() => {
          const before = document.createElement("button");
          before.textContent = "Before";
          document.body.prepend(before);
          return before;
        }),
        (before) => Effect.sync(() => before.remove())
      );
      const { shadow } = yield* mountOverlayCase(InfoTipCases.closed);
      const button = infoButton(shadow);

      // Pressed, then released off the button: no click.
      yield* step(() => userEvent.dragAndDrop(button, label(shadow)));
      expect(button.getAttribute("aria-expanded")).toBe("false");

      before.focus();
      yield* step(() => userEvent.tab());
      expect(focusedElement()).toBe(button);
      yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
      expect(button.getAttribute("aria-expanded")).toBe("true");
    })
  );
});
