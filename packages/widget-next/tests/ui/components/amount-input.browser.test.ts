import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { cdp, userEvent } from "vitest/browser";

import { AmountInputCases } from "../../../src/ui/components/amount-input.cases.ts";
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
          cdp().send("Emulation.setEmulatedMedia", {
            features: [{ name: "prefers-reduced-motion", value }],
          })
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
      const full = "12,345.570555185041210512345";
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

  it.effect("refuses a paste in another language's separators", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("empty");

      yield* user(() => userEvent.click(input));
      yield* paste(input, "123,45");
      expect(input.value).toBe("");
      yield* paste(input, "123,4567");
      expect(input.value).toBe("");
      expect(sent()).toBe("");

      yield* paste(input, "1,234");
      yield* user(() => userEvent.keyboard("{Backspace}"));
      yield* poll(() => input.value, "123");
      expect(sent()).toBe("123");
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

  it.effect("accepts the spaces people paste for a space separator", () =>
    Effect.gen(function* () {
      const { input, sent } = yield* mountAmount("french");

      yield* user(() => userEvent.click(input));
      yield* paste(input, "12 345,06");
      yield* poll(sent, "12345.06");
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
