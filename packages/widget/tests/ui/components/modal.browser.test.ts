import { afterEach, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { page, userEvent } from "vitest/browser";

import { ModalCases } from "../../../src/ui/components/modal.cases.ts";
import {
  focusedElement,
  mountOverlayCase,
  step,
} from "../../support/overlay-stage.ts";

const byTestId = (shadow: ShadowRoot, testId: string) => {
  const element = shadow.querySelector<HTMLElement>(
    `[data-testid="${testId}"]`
  );
  if (element === null) throw new Error(`No ${testId}`);
  return element;
};

const dialog = (shadow: ShadowRoot) =>
  shadow.querySelector<HTMLElement>('[role="dialog"]');

/** Whether the dialog shows: drawn, and not hidden for another surface. */
const shows = (shadow: ShadowRoot) =>
  dialog(shadow)?.checkVisibility({ visibilityProperty: true }) === true;

/**
 * Opens the Modal from its opener by the keyboard: WebKit leaves a pressed
 * button unfocused, so only a keyboard press focuses the opener there.
 */
const openByKeyboard = (opener: HTMLElement) =>
  Effect.gen(function* () {
    opener.focus();
    yield* step(() => userEvent.keyboard("{Enter}"));
  });

const focusWithin = (element: Element | null) =>
  element !== null && element.contains(focusedElement());

afterEach(() => page.viewport(800, 900));

describe("Modal", () => {
  it.live("traps focus, closes on Escape and returns focus to its opener", () =>
    Effect.gen(function* () {
      const { shadow, stack } = yield* mountOverlayCase(ModalCases.closed);
      const opener = byTestId(shadow, "opener");

      yield* openByKeyboard(opener);
      yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
      expect(dialog(shadow)?.getAttribute("aria-labelledby")).not.toBeNull();
      yield* step(() =>
        expect.poll(() => focusWithin(dialog(shadow))).toBe(true)
      );
      for (let presses = 0; presses < 4; presses++) {
        yield* step(() => userEvent.tab());
        expect(focusWithin(dialog(shadow))).toBe(true);
      }
      yield* step(() => expect.poll(() => stack.isOpen()).toBe(true));

      yield* step(() => userEvent.keyboard("{Escape}"));
      yield* step(() => expect.poll(() => dialog(shadow)).toBeNull());
      yield* step(() => expect.poll(() => stack.isOpen()).toBe(false));
      expect(focusedElement()).toBe(opener);
    })
  );

  it.live("closes from its close button and from a press outside", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(ModalCases.closed);
      const opener = byTestId(shadow, "opener");

      yield* openByKeyboard(opener);
      yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
      yield* step(() => userEvent.click(byTestId(shadow, "modal-close")));
      yield* step(() => expect.poll(() => dialog(shadow)).toBeNull());
      yield* step(() => expect.poll(() => focusedElement()).toBe(opener));

      yield* step(() => userEvent.click(opener));
      yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
      yield* step(() =>
        page
          .elementLocator(document.body)
          .click({ position: { x: 10, y: 880 } })
      );
      yield* step(() => expect.poll(() => dialog(shadow)).toBeNull());
    })
  );

  it.live("is a centered dialog from 520px and a bottom sheet below", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(ModalCases.open);
      yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
      const wide = byTestId(shadow, "modal").getBoundingClientRect();
      expect(Math.round(wide.left + wide.width / 2)).toBe(400);
      expect(wide.width).toBe(440);

      yield* step(() => page.viewport(400, 800));
      yield* step(() =>
        expect
          .poll(() =>
            Math.round(byTestId(shadow, "modal").getBoundingClientRect().bottom)
          )
          .toBe(800)
      );
      expect(byTestId(shadow, "modal").getBoundingClientRect().width).toBe(400);
    })
  );

  it.live(
    "steps aside for another surface and returns focus to its first opener",
    () =>
      Effect.gen(function* () {
        const { shadow, stack } = yield* mountOverlayCase(
          ModalCases.steppedAside
        );
        const opener = byTestId(shadow, "opener");

        yield* openByKeyboard(opener);
        yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
        const wallet = [...shadow.querySelectorAll("button")].find(
          (button) => button.textContent === "Open the wallet's modal"
        );
        if (wallet === undefined) throw new Error("No wallet button");
        yield* step(() => userEvent.click(wallet));
        yield* step(() => expect.poll(() => shows(shadow)).toBe(false));
        // As the old Modal's `suspended`: out of the document, its opener kept.
        expect(dialog(shadow)).toBeNull();
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(false));

        const close = byTestId(shadow, "wallet-modal-close");
        yield* step(() => userEvent.click(close));
        yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
        yield* step(() =>
          expect.poll(() => focusWithin(dialog(shadow))).toBe(true)
        );
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(true));

        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => dialog(shadow)).toBeNull());
        expect(focusedElement()).toBe(opener);
      })
  );

  it.live(
    "closes a Select inside it first on Escape, its list painted above it",
    () =>
      Effect.gen(function* () {
        const { shadow, stack } = yield* mountOverlayCase(
          ModalCases.withSelect
        );
        yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
        const trigger = byTestId(shadow, "network");

        yield* step(() => userEvent.click(trigger));
        const list = () =>
          shadow.querySelector<HTMLElement>('[role="listbox"]');
        yield* step(() =>
          expect.poll(() => list()?.checkVisibility()).toBe(true)
        );
        const option = [...shadow.querySelectorAll('[role="option"]')].find(
          (element) => element.textContent === "Solana"
        );
        if (option === undefined) throw new Error("No Solana option");
        const box = option.getBoundingClientRect();
        expect(
          list()?.contains(
            shadow.elementFromPoint(
              box.left + box.width / 2,
              box.top + box.height / 2
            )
          )
        ).toBe(true);

        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() =>
          expect.poll(() => list()?.checkVisibility() ?? false).toBe(false)
        );
        expect(shows(shadow)).toBe(true);
        yield* step(() => expect.poll(() => focusedElement()).toBe(trigger));

        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => dialog(shadow)).toBeNull());
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(false));
      })
  );

  it.live("lets the keyboard scroll a body with nothing to focus", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(ModalCases.scrolls);
      yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
      const body = byTestId(shadow, "modal-body");

      yield* step(() =>
        expect.poll(() => body.getAttribute("tabindex")).toBe("0")
      );
      expect(body.getAttribute("role")).toBe("region");
      expect(focusedElement()).toBe(dialog(shadow));

      // Keyboard scrolling is the browser's default action for a trusted
      // key, so these press through Playwright.
      yield* step(() => userEvent.tab());
      yield* step(() => userEvent.tab());
      expect(focusedElement()).toBe(body);
      expect(body.scrollTop).toBe(0);
      yield* step(() => userEvent.keyboard("{PageDown}"));
      yield* step(() => expect.poll(() => body.scrollTop).toBeGreaterThan(0));
      const afterPageDown = body.scrollTop;
      yield* step(() => userEvent.keyboard("{ArrowDown}"));
      yield* step(() =>
        expect.poll(() => body.scrollTop).toBeGreaterThan(afterPageDown)
      );
    })
  );

  it.live("takes no Tab stop for a text-only body that fits", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(ModalCases.back);
      yield* step(() => expect.poll(() => shows(shadow)).toBe(true));
      const body = byTestId(shadow, "modal-body");

      // Past the frames in which an overflowing body becomes a Tab stop.
      yield* step(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve))
          )
      );
      expect(body.scrollHeight).toBe(body.clientHeight);
      expect(body.hasAttribute("tabindex")).toBe(false);
    })
  );
});
