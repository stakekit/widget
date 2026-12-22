import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { cdp, userEvent } from "vitest/browser";

import {
  ButtonCases,
  IconButtonCases,
} from "../../../src/ui/components/button.cases.ts";
import type { ColorScheme } from "../../../src/ui/composition.ts";
import { byRole, mountCase } from "../../support/mount-view.ts";

/** Moves the primary mouse button at an element's center, down or up. */
const mouse = (type: "mousePressed" | "mouseReleased", element: Element) => {
  const box = element.getBoundingClientRect();
  return cdp().send("Input.dispatchMouseEvent", {
    type,
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
    button: "left",
    clickCount: 1,
  });
};

/** An element's style once its running transitions finish. */
const settledStyle = async (element: Element) => {
  await Promise.all(
    element.getAnimations().map((animation) => animation.finished)
  );
  return getComputedStyle(element);
};

const pressedText = (root: Element) =>
  root.textContent?.match(/Pressed \d+ times/)?.[0];

describe("Button", () => {
  it.effect(
    "is reached by Tab and pressed by Enter and Space, ringed outside its edge",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(ButtonCases.pressable);
        const button = byRole(root, "button", "Stake");

        yield* Effect.promise(() => userEvent.tab());
        expect(button.matches(":focus")).toBe(true);
        const ring = getComputedStyle(button);
        expect(ring.outlineStyle).toBe("solid");
        expect(Number.parseFloat(ring.outlineOffset)).toBeGreaterThan(0);

        yield* Effect.promise(() => userEvent.keyboard("{Enter}"));
        yield* Effect.promise(() =>
          expect.poll(() => pressedText(root)).toBe("Pressed 1 times")
        );
        yield* Effect.promise(() => userEvent.keyboard(" "));
        yield* Effect.promise(() =>
          expect.poll(() => pressedText(root)).toBe("Pressed 2 times")
        );
      })
  );

  it.effect(
    "disables immediately and swaps the label for a spinner without resizing",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(ButtonCases.loading);
        const button = byRole(root, "button", "Stake");
        expect(button.getAttribute("aria-disabled")).toBe("true");
        expect(button.getAttribute("aria-busy")).toBe("true");
        const width = button.getBoundingClientRect().width;
        const sample = (milliseconds: number) => {
          for (const animation of button.getAnimations({ subtree: true })) {
            animation.pause();
            animation.currentTime = milliseconds;
          }
          return [...button.children].map((part) =>
            part.checkVisibility({
              opacityProperty: true,
              visibilityProperty: true,
            })
          );
        };
        expect(sample(100)).toEqual([true, false]);
        expect(sample(250)).toEqual([false, true]);
        expect(button.getBoundingClientRect().width).toBe(width);
        expect(byRole(root, "button", "Stake")).toBe(button);
      })
  );

  it.effect("keeps focus while busy, sending nothing until it is done", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(ButtonCases.saving);
      const button = byRole(root, "button", "Stake");
      button.focus();
      yield* Effect.promise(() => userEvent.keyboard("{Enter}"));
      yield* Effect.promise(() =>
        expect.poll(() => button.getAttribute("aria-busy")).toBe("true")
      );
      expect(button.matches(":focus")).toBe(true);
      yield* Effect.promise(() => userEvent.keyboard("{Enter}"));
      yield* Effect.promise(() => userEvent.keyboard(" "));
      expect(pressedText(root)).toBe("Pressed 1 times");

      byRole(root, "button", "Finish").click();
      yield* Effect.promise(() =>
        expect.poll(() => button.getAttribute("aria-busy")).toBeNull()
      );
      expect(button.matches(":focus")).toBe(true);
      yield* Effect.promise(() => userEvent.keyboard("{Enter}"));
      yield* Effect.promise(() =>
        expect.poll(() => pressedText(root)).toBe("Pressed 3 times")
      );
    })
  );

  it.effect("leaves the tab order while disabled", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(ButtonCases.disabled);

      yield* Effect.promise(() => userEvent.tab());
      expect(root.querySelector(":focus")).toBeNull();
      expect(pressedText(root)).toBe("Pressed 0 times");
    })
  );

  it.effect("keeps a disabled primary or soft button readable", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(ButtonCases.disabledLook);
      const look = (name: string) =>
        getComputedStyle(byRole(root, "button", name));
      const enabled = look("Enabled");

      for (const name of ["Disabled", "Disabled soft"]) {
        const disabled = look(name);
        expect(disabled.backgroundColor).not.toBe(enabled.backgroundColor);
        expect(disabled.color).not.toBe(enabled.color);
        expect(Number(disabled.opacity)).toBe(1);
      }
      expect(look("Disabled").backgroundColor).toBe(
        look("Disabled soft").backgroundColor
      );
      expect(Number(look("Disabled secondary").opacity)).toBeLessThan(0.5);
    })
  );

  it.effect("rounds its corners by its size", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(ButtonCases.variantsAndSizes);
      const corner = (size: string) =>
        Number.parseFloat(
          getComputedStyle(byRole(root, "button", `primary ${size}`))
            .borderTopLeftRadius
        );

      expect(corner("sm")).toBeLessThan(corner("md"));
      expect(corner("md")).toBeLessThan(corner("lg"));
      expect(corner("cta")).toBe(corner("lg"));
    })
  );

  it.effect("shares a row when both labels fit, else stacks", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(ButtonCases.sharedRow);
      const row = byRole(root, "button", "Cancel").parentElement;
      if (row === null) throw new Error("No row");
      const boxes = () =>
        [...row.querySelectorAll("button")].map((button) =>
          button.getBoundingClientRect()
        );

      row.style.width = "360px";
      const [wideFirst, wideSecond] = boxes();
      expect(wideFirst?.top).toBe(wideSecond?.top);
      expect(wideFirst?.width).toBe(wideSecond?.width);

      row.style.width = "120px";
      const [narrowFirst, narrowSecond] = boxes();
      expect(narrowSecond?.top).toBeGreaterThan(narrowFirst?.top ?? 0);
    })
  );

  describe.each<ColorScheme>(["light", "dark"])("in %s", (colorScheme) => {
    it.effect.each([
      ["primary", "backgroundColor"],
      ["soft", "backgroundColor"],
      ["danger", "borderTopColor"],
    ] as const)(
      "changes the %s button's %s on hover and its fill while pressed",
      ([variant, hoverProperty]) =>
        Effect.gen(function* () {
          const root = yield* mountCase(ButtonCases.variantsAndSizes, {
            colorScheme,
          });
          const button = byRole(root, "button", `${variant} md`);
          const resting = yield* Effect.promise(() => settledStyle(button));
          const restingHover = resting[hoverProperty];
          const restingFill = resting.backgroundColor;

          yield* Effect.promise(() => userEvent.hover(button));
          yield* Effect.promise(() =>
            expect
              .poll(() => getComputedStyle(button)[hoverProperty])
              .not.toBe(restingHover)
          );
          const hoveredFill = (yield* Effect.promise(() =>
            settledStyle(button)
          )).backgroundColor;

          yield* Effect.promise(() => mouse("mousePressed", button));
          yield* Effect.promise(() =>
            expect
              .poll(() => getComputedStyle(button).backgroundColor)
              .not.toBe(hoveredFill)
          );
          const pressedFill = (yield* Effect.promise(() =>
            settledStyle(button)
          )).backgroundColor;
          yield* Effect.promise(() => mouse("mouseReleased", button));

          expect(pressedFill).not.toBe(restingFill);
        })
    );
  });
});

describe("IconButton", () => {
  it.effect("is pressed by Enter", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(IconButtonCases.pressable);

      byRole(root, "button", "Close").focus();
      yield* Effect.promise(() => userEvent.keyboard("{Enter}"));
      yield* Effect.promise(() =>
        expect.poll(() => pressedText(root)).toBe("Pressed 1 times")
      );
    })
  );
});
