import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { page, userEvent } from "vitest/browser";

import { SelectCases } from "../../../src/ui/components/select.cases.ts";
import {
  focusedElement,
  mountOverlayCase,
  step,
} from "../../support/overlay-stage.ts";

const listbox = (shadow: ShadowRoot) =>
  shadow.querySelector<HTMLElement>('[role="listbox"]');

const option = (shadow: ShadowRoot, name: string) =>
  [...shadow.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) => element.textContent === name
  );

const shown = (shadow: ShadowRoot) =>
  listbox(shadow)?.checkVisibility() === true;

describe("Select", () => {
  it.live("opens by keyboard, moves by arrows and picks with Enter", () =>
    Effect.gen(function* () {
      const { shadow, stack } = yield* mountOverlayCase(SelectCases.chosen);
      const trigger = shadow.querySelector("[data-testid=network]");

      yield* step(() => userEvent.tab());
      expect(focusedElement()).toBe(trigger);
      yield* step(() => userEvent.keyboard("{ArrowDown}"));
      yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
      expect(listbox(shadow)?.getAttribute("aria-label")).toBe("Network");
      yield* step(() => expect.poll(() => stack.isOpen()).toBe(true));
      expect(focusedElement()).toBe(option(shadow, "Ethereum"));

      yield* step(() => userEvent.keyboard("{ArrowDown}"));
      expect(focusedElement()).toBe(option(shadow, "Solana"));
      yield* step(() => userEvent.keyboard("{Enter}"));
      yield* step(() => expect.poll(() => shown(shadow)).toBe(false));
      expect(trigger?.textContent).toBe("Solana");
      expect(focusedElement()).toBe(trigger);
      yield* step(() => expect.poll(() => stack.isOpen()).toBe(false));
    })
  );

  it.live(
    "closes on Escape through the overlay stack, focus back on the trigger",
    () =>
      Effect.gen(function* () {
        const { shadow } = yield* mountOverlayCase(SelectCases.chosen);
        const trigger = shadow.querySelector<HTMLElement>(
          "[data-testid=network]"
        );
        if (trigger === null) throw new Error("No trigger");

        yield* step(() => userEvent.click(trigger));
        yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => shown(shadow)).toBe(false));
        expect(trigger.textContent).toBe("Ethereum");
        yield* step(() => expect.poll(() => focusedElement()).toBe(trigger));
      })
  );

  it.live("picks with a press and closes on a press outside", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectCases.placeholder);
      const trigger = shadow.querySelector<HTMLElement>(
        '[aria-label="Network"]'
      );
      if (trigger === null) throw new Error("No trigger");
      expect(trigger.textContent).toBe("Choose a network");

      yield* step(() => userEvent.click(trigger));
      yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
      const solana = option(shadow, "Solana");
      if (solana === undefined) throw new Error("No Solana option");
      yield* step(() => userEvent.click(solana));
      yield* step(() => expect.poll(() => shown(shadow)).toBe(false));
      expect(trigger.textContent).toBe("Solana");

      yield* step(() => userEvent.click(trigger));
      yield* step(() => expect.poll(() => shown(shadow)).toBe(true));
      yield* step(() =>
        page
          .elementLocator(document.body)
          .click({ position: { x: 700, y: 800 } })
      );
      yield* step(() => expect.poll(() => shown(shadow)).toBe(false));
      expect(trigger.textContent).toBe("Solana");
    })
  );

  it.live("names the screen reader's close button in the caller's words", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectCases.open);
      yield* step(() => expect.poll(() => shown(shadow)).toBe(true));

      const buttons = [
        ...shadow.querySelectorAll<HTMLElement>('span[role="button"]'),
      ];
      expect(
        buttons.map((button) => button.getAttribute("aria-label"))
      ).toEqual(["Close the list"]);
    })
  );

  it.live("names an icon trigger by its choice", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(SelectCases.iconTrigger);

      expect(
        shadow.querySelector('[aria-label="Sort yields: Highest TVL"]')
      ).not.toBeNull();
    })
  );
});
