import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import { SwitchCases } from "../../../src/ui/components/choices.cases.ts";
import { FieldCases } from "../../../src/ui/components/field.cases.ts";
import { mountCase } from "../../support/mount-view.ts";

/** The text of the elements an element's `aria-describedby` names. */
const descriptionOf = (element: Element) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter((id) => id !== "")
    .map(
      (id) =>
        element.getRootNode() instanceof ShadowRoot &&
        (element.getRootNode() as ShadowRoot).getElementById(id)?.textContent
    )
    .join(" ");

const searchbox = (root: Element) => {
  const input = root.querySelector('input[type="search"]');
  if (input === null) throw new Error("No search box");
  return input;
};

describe("Field", () => {
  it.effect("names its input by the label and describes it", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(FieldCases.default);
      const input = searchbox(root);
      const label = root.querySelector("label");

      expect(label?.htmlFor).toBe(input.id);
      expect(descriptionOf(input)).toBe("By name or symbol");
    })
  );

  it.effect("describes its input by the error in the description's place", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(FieldCases.withError);

      expect(descriptionOf(searchbox(root))).toBe("No token matches");
    })
  );

  it.effect("describes its input by the warning beside the description", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(FieldCases.withWarning);

      expect(descriptionOf(searchbox(root))).toBe(
        "Some networks are unavailable By name or symbol"
      );
    })
  );
});

describe("Switch", () => {
  it.effect("toggles on Space", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(SwitchCases.off);
      const control = root.querySelector('[role="switch"]');
      if (!(control instanceof HTMLElement)) throw new Error("No switch");

      control.focus();
      yield* Effect.promise(() => userEvent.keyboard(" "));
      yield* Effect.promise(() =>
        expect.poll(() => control.getAttribute("aria-checked")).toBe("true")
      );
    })
  );
});
