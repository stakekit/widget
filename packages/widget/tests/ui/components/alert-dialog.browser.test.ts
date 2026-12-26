import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { page, userEvent } from "vitest/browser";

import { AlertDialogCases } from "../../../src/ui/components/alert-dialog.cases.ts";
import {
  focusedElement,
  mountOverlayCase,
  step,
} from "../../support/overlay-stage.ts";

const alert = (shadow: ShadowRoot) =>
  shadow.querySelector<HTMLElement>('[role="alertdialog"]');

const button = (shadow: ShadowRoot, name: string) => {
  const found = [...shadow.querySelectorAll("button")].find(
    (element) => element.textContent === name
  );
  if (found === undefined) throw new Error(`No ${name} button`);
  return found;
};

describe("AlertDialog", () => {
  it.live(
    "starts on cancel, stays open on a press outside and cancels on Escape",
    () =>
      Effect.gen(function* () {
        const { shadow, stack } = yield* mountOverlayCase(
          AlertDialogCases.closed
        );
        const opener = shadow.querySelector<HTMLElement>(
          "[data-testid=opener]"
        );
        if (opener === null) throw new Error("No opener");

        opener.focus();
        yield* step(() => userEvent.keyboard("{Enter}"));
        yield* step(() =>
          expect.poll(() => alert(shadow)?.checkVisibility()).toBe(true)
        );
        expect(alert(shadow)?.getAttribute("aria-describedby")).not.toBeNull();
        yield* step(() =>
          expect.poll(() => focusedElement()).toBe(button(shadow, "Stay"))
        );
        // Focus can move before the dialog's overlay subscription starts.
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(true));

        yield* step(() =>
          page
            .elementLocator(document.body)
            .click({ position: { x: 10, y: 880 } })
        );
        expect(alert(shadow)).not.toBeNull();

        yield* step(() => userEvent.keyboard("{Escape}"));
        yield* step(() => expect.poll(() => alert(shadow)).toBeNull());
        yield* step(() => expect.poll(() => stack.isOpen()).toBe(false));
        expect(focusedElement()).toBe(opener);
      })
  );

  it.live("sends confirm from its confirm button", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountOverlayCase(AlertDialogCases.open);
      yield* step(() =>
        expect.poll(() => alert(shadow)?.checkVisibility()).toBe(true)
      );

      const leave = [...(alert(shadow)?.querySelectorAll("button") ?? [])].find(
        (element) => element.textContent === "Leave"
      );
      if (leave === undefined) throw new Error("No Leave button");
      yield* step(() => userEvent.click(leave));
      yield* step(() =>
        expect
          .poll(
            () => shadow.querySelector("[data-testid=pressed]")?.textContent
          )
          .toBe("confirm")
      );
    })
  );
});
