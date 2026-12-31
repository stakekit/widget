import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import { type ControlledSample, controlledCases } from "../case-samples.ts";
import { AmountInput, Button, Field } from "../index.ts";
import type { AmountSeparators } from "./amount-input-text.ts";

const english: AmountSeparators = { decimal: ".", group: "," };
const german: AmountSeparators = { decimal: ",", group: "." };
const french: AmountSeparators = { decimal: ",", group: "\u202F" };

/**
 * The amount typed, whether the language switched to German, the focus
 * requests made and the blurs seen.
 */
const AmountState = Schema.Struct({
  amount: Schema.String,
  switched: Schema.Boolean,
  focusRequest: Schema.Number,
  blurs: Schema.Number,
});
type AmountState = typeof AmountState.Type;

/**
 * What leaves the part, hidden, so a test reads it: the amount it last sent
 * and the blurs it reported.
 */
const readouts = <M>(h: Html.H<M>, state: AmountState) => [
  h.span
    .attrs({ hidden: "", "data-testid": "amount-value" })
    .children(state.amount),
  h.span
    .attrs({ hidden: "", "data-testid": "amount-blurs" })
    .children(String(state.blurs)),
];

/**
 * An amount in a 240px row, as an amount panel lays it out, optionally
 * beside a control standing for the rest of the page: one that switches the
 * language to German, or a prompt that asks for an amount.
 */
const amount = (
  initial: string,
  options: Readonly<{
    separators?: AmountSeparators;
    invalid?: boolean;
    disabled?: boolean;
    shrink?: boolean;
    control?: "switchLanguage" | "requestFocus";
  }> = {}
): ControlledSample<AmountState> => ({
  initial: { amount: initial, switched: false, focusRequest: 0, blurs: 0 },
  view: (h, state, set) =>
    h.div
      .attr(
        "style",
        "display: flex; align-items: center; gap: 8px; width: 240px"
      )
      .children(
        AmountInput(h, {
          value: state.amount,
          onChange: (next) => set({ ...state, amount: next }),
          onBlur: set({ ...state, blurs: state.blurs + 1 }),
          separators: state.switched ? german : (options.separators ?? english),
          label: "Amount",
          invalid: options.invalid ?? false,
          disabled: options.disabled ?? false,
          shrink: options.shrink ?? true,
          focusRequest: state.focusRequest,
        }),
        ...readouts(h, state),
        // Keeps focus in the amount, as a language change elsewhere would.
        options.control === "switchLanguage" &&
          Button(h, {
            label: "Switch language",
            variant: "secondary",
            onPress: set({ ...state, switched: true }),
          }).on("mousedown", () => undefined, { preventDefault: "always" }),
        options.control === "requestFocus" &&
          Button(h, {
            label: "Enter an amount",
            variant: "secondary",
            onPress: set({ ...state, focusRequest: state.focusRequest + 1 }),
          })
      ),
});

export const AmountInputCases = controlledCases("AmountInput", AmountState, {
  empty: amount(""),
  /** A zero amount reads as none: the muted `0` placeholder. */
  zero: amount("0"),
  grouped: amount("1234567.89"),
  invalid: amount("250", { invalid: true }),
  disabled: amount("10", { disabled: true }),
  /** A full-precision amount, such as Max fills, unfocused. */
  fullPrecision: amount("12345.570555185041210512345"),
  /** A tiny amount too long to fit keeps its first non-zero digit. */
  tiny: amount(`0.${"0".repeat(70)}123456789`),
  exact: amount("98765432109876543210.0123456789"),
  editing: amount("1234"),
  german: amount("", { separators: german }),
  french: amount("", { separators: french }),
  noShrink: amount("", { shrink: false }),
  /** A language change from elsewhere while the amount is focused. */
  switchingLanguage: amount("", { control: "switchLanguage" }),
  /** A prompt elsewhere asks for an amount: each request focuses it. */
  focusRequest: amount("", { control: "requestFocus" }),
  /** In a `Field`, whose label names it and whose error marks it. */
  inField: {
    initial: { amount: "5000", switched: false, focusRequest: 0, blurs: 0 },
    view: (h, state, set) =>
      Field(h, {
        label: "Stake amount",
        error: "Not enough ETH",
        input: (field) =>
          AmountInput(h, {
            value: state.amount,
            onChange: (next) => set({ ...state, amount: next }),
            separators: english,
            field,
          }),
      }),
  },
});
