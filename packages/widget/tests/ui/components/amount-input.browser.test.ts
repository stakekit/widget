import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { userEvent } from "vitest/browser";

import { AmountInputCases } from "../../../src/ui/components/amount-input.cases.ts";
import { AmountPanelCases } from "../../../src/ui/patterns/amount-panel.cases.ts";
import { emulateMediaFeature } from "../../support/emulated-media.ts";
import { frames } from "../../support/list-rows.ts";
import { byRole, byTestId, mountCase } from "../../support/mount-view.ts";

type AmountCase = keyof typeof AmountInputCases;

const amountField = (root: Element) => {
  const input = root.querySelector<HTMLInputElement>(
    "input[aria-label='Amount']"
  );
  if (input === null) throw new Error("No amount input");
  return input;
};

/** Mounts an AmountInput Case: its input, and the amount it last sent. */
const mountAmount = (name: AmountCase) =>
  Effect.map(mountCase(AmountInputCases[name]), (root) => ({
    root,
    input: amountField(root),
    sent: () => byTestId(root, "amount-value").textContent,
  }));

const user = <A>(step: () => Promise<A>) => Effect.promise(step);

/**
 * Pastes `text` into the focused `input` as the browser does: a cancelable
 * `paste` carrying it, then, unless cancelled, its insertion.
 */
const paste = (input: HTMLInputElement, text: string) =>
  Effect.sync(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    const event = new ClipboardEvent("paste", {
      clipboardData,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    if (input.dispatchEvent(event)) {
      document.execCommand("insertText", false, text);
    }
  });

const poll = (read: () => unknown, expected: unknown) =>
  Effect.promise(() => expect.poll(read).toBe(expected));

/** The whole text of the `fullPrecision` Case, which its input can't fit. */
const full = "12,345.570555185041210512345";

/** Mounts `fullPrecision`, its input showing fewer digits than it holds. */
const mountShortened = Effect.gen(function* () {
  const mounted = yield* mountAmount("fullPrecision");
  yield* poll(() => mounted.input.value !== full, true);
  return mounted;
});

/** Tabs into the shortened amount from a button on one side of it. */
const tabInto = (from: "before" | "after") =>
  Effect.gen(function* () {
    const mounted = yield* mountShortened;
    const button = yield* Effect.acquireRelease(
      Effect.sync(() => document.createElement("button")),
      (element) => Effect.sync(() => element.remove())
    );
    if (from === "before") document.body.prepend(button);
    else document.body.append(button);
    button.focus();
    yield* user(() => userEvent.tab({ shift: from === "after" }));
    expect(mounted.input.matches(":focus")).toBe(true);
    return mounted;
  });

describe("AmountInput", () => {
  it.effect("shows a zero amount as the muted 0 placeholder", () =>
    Effect.gen(function* () {
      const { input } = yield* mountAmount("zero");

      expect(input.value).toBe("");
      expect(input.placeholder).toBe("0");
      yield* user(() => userEvent.click(input));
      expect(input.value).toBe("");
    })
  );

  it.effect("draws no focus mark of its own", () =>
    Effect.gen(function* () {
      const { input } = yield* mountAmount("empty");

      yield* user(() => userEvent.tab());
      expect(input.matches(":focus")).toBe(true);
      const focused = getComputedStyle(input);
      expect(focused.outlineStyle).toBe("none");
      expect(focused.backgroundImage).toBe("none");
      expect(focused.boxShadow).toBe("none");
    })
  );

  it.effect("groups the amount in the language's separators", () =>
    Effect.gen(function* () {
      const { input } = yield* mountAmount("grouped");

      expect(input.value).toBe("1,234,567.89");
    })
  );

  it.effect("marks an invalid amount", () =>
    Effect.gen(function* () {
      const { input } = yield* mountAmount("invalid");

      expect(input.getAttribute("aria-invalid")).toBe("true");
    })
  );

  it.effect("shakes once it turns invalid, unless motion is reduced", () =>
    Effect.gen(function* () {
      /** How long the invalid amount's shake runs. */
      const shake = Effect.scoped(
        Effect.map(mountAmount("invalid"), ({ input }) =>
          input.parentElement === null
            ? ""
            : getComputedStyle(input.parentElement).animationDuration
        )
      );
      const emulate = (value: "reduce" | "") =>
        Effect.promise(() =>
          emulateMediaFeature("prefers-reduced-motion", value)
        );

      const animated = yield* shake;
      const reduced = yield* emulate("reduce").pipe(
        Effect.andThen(shake),
        Effect.ensuring(emulate(""))
      );

      expect(animated).not.toBe("0s");
      expect(animated).not.toBe("");
      expect(reduced).toBe("0s");
    })
  );

  it.effect("round-trips more digits than a number holds, both ways", () =>
    Effect.gen(function* () {
      const typed =
        "123456789012345678901234567890.123456789012345678901234567";
      const grouped =
        "123,456,789,012,345,678,901,234,567,890.123456789012345678901234567";
      const { input, sent } = yield* mountAmount("empty");

      yield* user(() => userEvent.click(input));
      yield* user(() => userEvent.keyboard(typed));
      yield* poll(sent, typed);
      expect(String(Number(typed))).not.toBe(typed);
      expect(input.value).toBe(grouped);

      // Unfocused, the fraction digits that do not fit drop.
      yield* user(() => userEvent.tab());
      yield* poll(() => input.value, "123,456,789,012,345,678,901,234,567,890");
      yield* user(() => userEvent.click(input));
      yield* poll(() => input.value, grouped);
    })
  );

  it.effect("keeps an amount handed in with more than 17 digits exact", () =>
    Effect.gen(function* () {
      const { input } = yield* mountAmount("exact");

      yield* user(() => userEvent.tab());
      yield* poll(() => input.value, "98,765,432,109,876,543,210.0123456789");
    })
  );

  it.effect("shows a full-precision amount with the digits that fit", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("fullPrecision");

      yield* poll(() => input.scrollWidth === input.clientWidth, true);
      yield* poll(() => input.value !== full, true);
      expect(input.value).toMatch(/^12,345\.5705\d*$/u);
      expect(full.startsWith(input.value)).toBe(true);
      expect(sent()).toBe("12345.570555185041210512345");

      yield* user(() => userEvent.tab());
      yield* poll(() => input.value, full);
    })
  );

  it.effect.each([
    ["Tab", "before"],
    ["Shift+Tab", "after"],
  ] as const)(
    "replaces the digits that did not fit too when typed over after %s",
    ([, from]) =>
      Effect.gen(function* () {
        const { input, sent } = yield* tabInto(from);

        yield* user(() => userEvent.keyboard("1.5"));
        yield* poll(sent, "1.5");
        expect(input.value).toBe("1.5");
      })
  );

  it.effect("clears the digits that did not fit too on Tab, Backspace", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* tabInto("before");

      yield* user(() => userEvent.keyboard("{Backspace}"));
      yield* poll(sent, "");
      expect(input.value).toBe("");
    })
  );

  it.effect("pastes over the digits that did not fit too after Tab", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* tabInto("before");

      yield* paste(input, "2.5");
      yield* poll(sent, "2.5");
      expect(input.value).toBe("2.5");
    })
  );

  it.effect("selects the whole amount when selected right after focus", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountShortened;

      // In one task, as a browser that selects after the `focus` event.
      input.focus();
      input.select();
      yield* poll(() => input.value, full);
      yield* user(() => userEvent.keyboard("1.5"));
      yield* poll(sent, "1.5");
    })
  );

  it.effect.each([
    ["a caret", 2, 2, "129345.570555185041210512345"],
    ["a partial selection", 2, 6, "129.570555185041210512345"],
  ] as const)(
    "keeps %s in place as focus shows every digit",
    ([, start, end, typed]) =>
      Effect.gen(function* () {
        const { input, sent } = yield* mountShortened;

        input.setSelectionRange(start, end);
        input.focus();
        yield* poll(() => input.value, full);
        expect(input.selectionStart).toBe(start);
        expect(input.selectionEnd).toBe(end);
        yield* user(() => userEvent.keyboard("9"));
        yield* poll(sent, typed);
      })
  );

  it.effect("keeps a selection to the end as its window loses focus", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountShortened;

      yield* user(() => userEvent.click(input));
      input.setSelectionRange(6, full.length);
      // The input stays the document's active element meanwhile.
      input.dispatchEvent(new FocusEvent("blur"));
      yield* poll(() => input.value !== full, true);
      input.dispatchEvent(new FocusEvent("focus"));
      yield* poll(() => input.value, full);
      expect(input.selectionStart).toBe(6);
      expect(input.selectionEnd).toBe(full.length);
      yield* user(() => userEvent.keyboard(".5"));
      yield* poll(sent, "12345.5");
    })
  );

  it.effect("keeps the digits that do not fit on an undo while unfocused", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountShortened;
      const edited = "12345.5705551850412105123456";

      yield* user(() => userEvent.click(input));
      input.setSelectionRange(full.length, full.length);
      yield* user(() => userEvent.keyboard("6"));
      yield* poll(sent, edited);
      input.blur();
      yield* poll(() => input.value.length < full.length, true);

      // The browser undoes the page's last edit wherever the focus is, and
      // reports it even though the text it was made in has been replaced.
      expect(document.execCommand("undo")).toBe(true);
      yield* user(() => frames(2));
      expect(sent()).toBe(edited);
    })
  );

  it.effect("keeps a tiny amount's first non-zero digit", () =>
    Effect.gen(function* () {
      const { input } = yield* mountAmount("tiny");

      yield* poll(() => input.value, `0.${"0".repeat(70)}1`);
    })
  );

  it.effect("keeps the integer part grouped while typing", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("empty");

      yield* user(() => userEvent.click(input));
      yield* user(() => userEvent.keyboard("1234567.50"));
      yield* poll(() => input.value, "1,234,567.50");
      expect(sent()).toBe("1234567.50");
    })
  );

  it.effect("keeps the caret after a digit typed mid-amount", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("editing");

      yield* user(() => userEvent.click(input));
      expect(input.value).toBe("1,234");
      input.setSelectionRange(1, 1);
      yield* user(() => userEvent.keyboard("5"));
      yield* poll(() => input.value, "15,234");
      expect(sent()).toBe("15234");
      yield* poll(() => input.selectionStart, 2);

      yield* user(() => userEvent.keyboard("6"));
      yield* poll(() => input.value, "156,234");
      yield* poll(() => input.selectionStart, 3);
    })
  );

  it.effect(
    "keeps typing at the same digits when a selection crosses groups",
    () =>
      Effect.gen(function* () {
        const { input, sent } = yield* mountAmount("grouped");

        yield* user(() => userEvent.click(input));
        input.setSelectionRange(2, 6, "backward");
        yield* user(() => userEvent.keyboard("9"));
        yield* poll(() => input.value, "19,567.89");
        yield* poll(() => input.selectionStart, 2);
        expect(input.selectionEnd).toBe(2);
        yield* user(() => userEvent.keyboard("8"));
        yield* poll(sent, "198567.89");
        expect(input.value).toBe("198,567.89");
        expect(input.selectionStart).toBe(3);
      })
  );

  it.effect("uses the keyboard decimal even next to an automatic group", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("editing");
      yield* user(() => userEvent.click(input));
      input.setSelectionRange(1, 1);
      yield* user(() => userEvent.keyboard(","));
      yield* poll(() => input.value, "1.234");
      yield* poll(() => input.selectionStart, 2);
      yield* user(() => userEvent.keyboard("0"));
      yield* poll(sent, "1.0234");
    })
  );

  it.effect("backspaces through a group without getting stuck on it", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("grouped");
      yield* user(() => userEvent.click(input));
      input.setSelectionRange(6, 6);
      yield* user(() => userEvent.keyboard("{Backspace}"));
      yield* poll(sent, "123567.89");
      expect(input.value).toBe("123,567.89");
      yield* poll(() => input.selectionStart, 3);
    })
  );

  it.effect("deletes the digit past a group separator on Delete", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("editing");

      yield* user(() => userEvent.click(input));
      input.setSelectionRange(1, 1);
      yield* user(() => userEvent.keyboard("{Delete}"));
      yield* poll(() => input.value, "134");
      expect(sent()).toBe("134");
      yield* poll(() => input.selectionStart, 1);
    })
  );

  it.effect("sends no amount for text without a digit", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("editing");

      yield* user(() => userEvent.click(input));
      input.select();
      yield* user(() => userEvent.keyboard("."));
      yield* poll(() => input.value, ".");
      yield* poll(sent, "");
    })
  );

  it.effect(
    "replaces a selection with a localized paste, preserving the suffix and caret",
    () =>
      Effect.gen(function* () {
        const { input, sent } = yield* mountAmount("editing");

        yield* user(() => userEvent.click(input));
        input.setSelectionRange(2, 4);
        yield* paste(input, "9\u202f876,50");
        yield* poll(sent, "19876.504");
        expect(input.value).toBe("19,876.504");
        yield* poll(() => input.selectionStart, 9);
        expect(input.selectionEnd).toBe(9);
        yield* user(() => userEvent.keyboard("1"));
        yield* poll(sent, "19876.5014");
      })
  );

  it.effect(
    "keeps the selection and explains an ambiguous paste until corrected",
    () =>
      Effect.gen(function* () {
        const root = yield* mountCase(AmountPanelCases.default);
        const input = byTestId(root, "amount");
        if (!(input instanceof HTMLInputElement))
          throw new Error("No amount input");

        yield* user(() => userEvent.click(input));
        input.select();
        yield* paste(input, "1,234");
        yield* poll(() => input.getAttribute("aria-invalid"), "true");
        expect(input.value).toBe("1.5");
        expect(input.selectionStart).toBe(0);
        expect(input.selectionEnd).toBe(3);
        const message = "Not pasted. Use a number like 1234.56.";
        const ids = input.getAttribute("aria-describedby")?.split(" ") ?? [];
        expect(
          ids.some(
            (id) =>
              root.querySelector(`#${CSS.escape(id)}`)?.textContent === message
          )
        ).toBe(true);

        yield* paste(input, "123,45");
        yield* poll(() => input.value, "123.45");
        expect(input.getAttribute("aria-invalid")).not.toBe("true");
        expect(root.textContent).not.toContain(message);
      })
  );

  it.effect("does not truncate or partially accept an oversized paste", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("editing");
      yield* user(() => userEvent.click(input));
      input.select();
      yield* paste(input, "1".repeat(80));
      yield* user(() => userEvent.tab());
      expect(input.value).toBe("1,234");
      expect(sent()).toBe("1234");
    })
  );

  it.effect(
    "waits for the IME to commit before grouping and moving the caret",
    () =>
      Effect.gen(function* () {
        const { input, sent } = yield* mountAmount("editing");
        yield* user(() => userEvent.click(input));
        input.setSelectionRange(3, 3);
        input.dispatchEvent(
          new CompositionEvent("compositionstart", { bubbles: true })
        );
        input.setRangeText("５６", 3, 3, "end");
        input.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            data: "５６",
            inputType: "insertCompositionText",
            isComposing: true,
          })
        );
        yield* user(() => frames(1));
        expect(input.value).toBe("1,2５６34");
        expect(sent()).toBe("1234");
        input.dispatchEvent(
          new CompositionEvent("compositionend", {
            bubbles: true,
            data: "５６",
          })
        );
        // Some keyboards send the unformatted value once more on commit.
        input.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            data: "５６",
            inputType: "insertFromComposition",
          })
        );
        yield* poll(sent, "125634");
        expect(input.value).toBe("125,634");
        yield* poll(() => input.selectionStart, 5);
      })
  );

  it.effect("shows the owner's amount after an IME commits on leaving", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(AmountPanelCases.maxChip);
      const input = byTestId(root, "amount") as HTMLInputElement;
      yield* user(() => userEvent.click(input));
      input.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true })
      );
      input.setRangeText("5", 0, 0, "end");
      input.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          data: "5",
          inputType: "insertCompositionText",
          isComposing: true,
        })
      );
      // As the browser does when a press elsewhere takes the focus: both in
      // one task.
      input.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true, data: "5" })
      );
      input.blur();
      yield* poll(() => root.textContent?.includes("$5"), true);

      yield* user(() => userEvent.click(byTestId(root, "max")));
      yield* poll(() => root.textContent?.includes("$12.5"), true);
      expect(input.value).toBe("12.5");
    })
  );

  it.effect("reads and shows the language's separators", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("german");

      yield* user(() => userEvent.click(input));
      yield* paste(input, "1.234,5");
      yield* poll(sent, "1234.5");

      yield* user(() => userEvent.keyboard("x"));
      yield* poll(() => input.value, "1.234,5");
      yield* paste(input, "1.2");
      yield* poll(() => input.value, "1.234,5");

      yield* user(() => userEvent.tab());
      yield* poll(() => input.value, "1.234,5");
      yield* user(() => userEvent.click(input));
      yield* poll(() => input.value, "1.234,5");
    })
  );

  it.effect("shows a focused amount in the new separators", () =>
    Effect.gen(function* () {
      const { root, input, sent } = yield* mountAmount("switchingLanguage");

      yield* user(() => userEvent.click(input));
      yield* user(() => userEvent.keyboard("1234.5"));
      yield* user(() =>
        userEvent.click(byRole(root, "button", "Switch language"))
      );

      expect(input.matches(":focus")).toBe(true);
      yield* poll(() => input.value, "1.234,5");
      yield* user(() => userEvent.keyboard("6"));
      yield* poll(sent, "1234.56");
    })
  );

  it.effect(
    "preserves a selection while a locale change reformats the amount",
    () =>
      Effect.gen(function* () {
        const { root, input, sent } = yield* mountAmount("switchingLanguage");

        yield* user(() => userEvent.click(input));
        yield* user(() => userEvent.keyboard("1234.5"));
        yield* poll(() => input.value, "1,234.5");
        input.setSelectionRange(2, 4);
        yield* user(() =>
          userEvent.click(byRole(root, "button", "Switch language"))
        );
        yield* poll(() => input.value, "1.234,5");
        expect(input.selectionStart).toBe(2);
        expect(input.selectionEnd).toBe(4);
        yield* user(() => userEvent.keyboard("7"));
        yield* poll(sent, "174.5");
        expect(input.value).toBe("174,5");
        yield* poll(() => input.selectionStart, 2);
      })
  );

  it.effect("accepts the spaces people paste for a space separator", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("french");

      yield* user(() => userEvent.click(input));
      yield* paste(input, "12 345,06");
      yield* poll(sent, "12345.06");
      input.select();
      yield* paste(input, "9,876.001");
      yield* poll(sent, "9876.001");
      expect(input.value).toBe("9\u202f876,001");
      input.select();
      yield* user(() => userEvent.keyboard("1.5"));
      yield* poll(sent, "1.5");
      expect(input.value).toBe("1,5");
    })
  );

  it.effect("sends no amount once cleared", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("editing");

      yield* user(() => userEvent.tab());
      expect(input.matches(":focus")).toBe(true);
      yield* user(() =>
        userEvent.keyboard(
          "{End}{Backspace}{Backspace}{Backspace}{Backspace}{Backspace}"
        )
      );
      yield* poll(sent, "");
    })
  );

  it.effect("steps the type down as the amount fills the input", () =>
    Effect.gen(function* () {
      const { input } = yield* mountAmount("empty");
      const size = () => getComputedStyle(input).fontSize;

      expect(size()).toBe("32px");
      yield* user(() => userEvent.click(input));
      yield* user(() => userEvent.keyboard("12345678901234"));
      yield* poll(() => size() !== "32px", true);
      yield* user(() => userEvent.keyboard("567890123456"));
      yield* poll(size, "20px");
    })
  );

  it.effect("holds the display size with shrinking off", () =>
    Effect.gen(function* () {
      const { input } = yield* mountAmount("noShrink");

      yield* user(() => userEvent.click(input));
      yield* user(() => userEvent.keyboard("12345678901234567890123456"));
      yield* poll(() => input.value.length > 26, true);
      expect(getComputedStyle(input).fontSize).toBe("32px");
    })
  );

  it.effect("takes no typing while disabled", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("disabled");

      expect(input.disabled).toBe(true);
      input.focus();
      yield* user(() => userEvent.keyboard("5"));
      expect(input.value).toBe("10");
      expect(sent()).toBe("10");
    })
  );
});
