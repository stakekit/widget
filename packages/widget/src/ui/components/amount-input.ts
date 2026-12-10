import * as stylex from "@stylexjs/stylex";
import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { Input } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import {
  displayShrinkSize,
  figureWeight,
  font,
  lineHeight,
  tracking,
} from "../tokens/typography.stylex.ts";
import {
  type AmountSeparators,
  deleteForwardPastGroup,
  dropFractionDigits,
  isMisgroupedPaste,
  isOtherDecimalSeparator,
  regroupAmountText,
  regroupedCaret,
  toAmountText,
  toDecimalString,
} from "./amount-input-text.ts";
import type { FieldSlot } from "./field.ts";

const shake = stylex.keyframes({
  "0%": { transform: "rotate(0deg)" },
  "33%": { transform: "rotate(-1.5deg)" },
  "66%": { transform: "rotate(1.5deg)" },
  "100%": { transform: "rotate(0deg)" },
});

const steps = ["step0", "step1", "step2", "step3"] as const;
type Step = (typeof steps)[number];

const Separators = Schema.Struct({
  decimal: Schema.String,
  group: Schema.String,
});

/**
 * The type step the text takes, and how many trailing fraction digits the
 * unfocused text drops when it does not fit even the last step.
 */
const Fit = Schema.Struct({
  step: Schema.Literals(steps),
  droppedDigits: Schema.Number,
});
type Fit = typeof Fit.Type;

/** What the user is typing, in the separators it was typed in. */
const Draft = Schema.Struct({ text: Schema.String, separators: Separators });
type Draft = typeof Draft.Type;

/**
 * The text an amount shows and is edited as: grouped, and empty for none or
 * zero, so both read as the muted `0` placeholder.
 */
const editText = (value: string, separators: AmountSeparators) =>
  value === "" || value === "0" ? "" : toAmountText(value, separators, true);

/**
 * The input's text: grouped while not focused; while focused, the draft, or
 * the amount again in new separators if the language changed meanwhile.
 */
const inputText = (
  draft: Draft | null,
  value: string,
  separators: AmountSeparators
) => {
  if (draft === null) return editText(value, separators);
  if (
    draft.separators.decimal === separators.decimal &&
    draft.separators.group === separators.group
  ) {
    return draft.text;
  }
  return editText(value, separators);
};

/**
 * The largest step whose text fits the input. A hidden copy of the text at
 * the first step is measured and scaled to the others; observing the copy
 * and the input measures again as the text changes and as the input
 * resizes. Past the last step, a hidden digit's width tells how many
 * fraction digits to drop; figures are tabular, so every digit is that wide.
 */
const fitOf = (input: HTMLElement, copy: HTMLElement, digit: HTMLElement) => {
  const width = input.clientWidth;
  const textWidth = copy.offsetWidth;
  const baseSize = Number.parseFloat(displayShrinkSize.step0);
  // Text width scales with font size at a fixed family and weight.
  const scale = (candidate: Step) =>
    Number.parseFloat(displayShrinkSize[candidate]) / baseSize;
  const step = steps.find((candidate) => textWidth * scale(candidate) <= width);
  if (step !== undefined) return { step, droppedDigits: 0 };
  const lastScale = scale("step3");
  return {
    step: "step3",
    droppedDigits: Math.ceil(
      (textWidth * lastScale - width) / (digit.offsetWidth * lastScale)
    ),
  } satisfies Fit;
};

/** Measures the amount's fit each time its text or its input resizes. */
const FitAmount = Mount.makeStream("FitAmount", {}, (root: HTMLElement) =>
  Stream.callback<Fit>((queue) => {
    const input = root.querySelector("input");
    const copy = root.querySelector<HTMLElement>("[data-measure='text']");
    const digit = root.querySelector<HTMLElement>("[data-measure='digit']");
    if (input === null || copy === null || digit === null) return Effect.void;
    return Effect.acquireRelease(
      Effect.sync(() => {
        const observer = new ResizeObserver(() => {
          Queue.offerUnsafe(queue, fitOf(input, copy, digit));
        });
        observer.observe(input);
        observer.observe(copy);
        return observer;
      }),
      (observer) => Effect.sync(() => observer.disconnect())
    );
  })
);

const AmountField = Html.ref("AmountField", "input");

const AmountInputMessage = UiSchema.TaggedEnum({
  FocusedAmount: {},
  BlurredAmount: {},
  EditedAmount: {
    value: Schema.String,
    inputType: Schema.String,
    caret: Schema.NullOr(Schema.Number),
  },
  RefusedPaste: {},
  MeasuredFit: Fit.fields,
  RequestedFocus: {},
  CompletedFieldCommand: {},
});

const AmountInputEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
  Blurred: {},
});

const focusField = HtmlCommand.focus(AmountField, () =>
  AmountInputMessage.CompletedFieldCommand()
);

/**
 * The typed text, the caret and the fit of an `AmountInput`: what it owns
 * apart from its value. Headless: `AmountInput` draws it.
 */
const AmountEditor = Html.component({
  name: "AmountInput",
  props: Schema.Struct({
    value: Schema.String,
    separators: Separators,
    disabled: Schema.Boolean,
    shrink: Schema.Boolean,
    focusRequest: Schema.Number,
  }),
  model: Schema.Struct({
    // `null` while not focused, which shows `value`.
    draft: Schema.NullOr(Draft),
    fit: Fit,
  }),
  message: AmountInputMessage,
  events: AmountInputEvents,
}).make({
  init: ($) => {
    const model = {
      draft: null,
      fit: { step: "step0" as const, droppedDigits: 0 },
    };
    return $.props.focusRequest > 0 ? $.set(model).run(focusField) : model;
  },
  onPropsChange: (props, previous) =>
    props.focusRequest > 0 && props.focusRequest !== previous.focusRequest
      ? AmountInputMessage.RequestedFocus()
      : undefined,
  update: {
    FocusedAmount: ($) =>
      $.evolve({
        draft: {
          text: editText($.props.value, $.props.separators),
          separators: $.props.separators,
        },
      }),
    BlurredAmount: ($) =>
      $.evolve({ draft: null }).emit(AmountInputEvents.Blurred()),
    EditedAmount: ($, { value, inputType, caret }) => {
      const { separators } = $.props;
      const text = inputText($.model.draft, $.props.value, separators);
      const at = caret ?? value.length;
      const typed =
        inputType === "deleteContentForward"
          ? deleteForwardPastGroup(text, value, at, separators)
          : value;
      if (
        !inputType.startsWith("delete") &&
        isOtherDecimalSeparator(typed, separators)
      ) {
        return $.model;
      }
      const next = regroupAmountText(typed, separators);
      if (next === null) return $.model;
      // Text with no digit yet, such as a lone decimal separator, holds no
      // amount.
      return $.evolve({ draft: { text: next, separators } })
        .emit(
          AmountInputEvents.Changed({
            value: toDecimalString(next, separators) ?? "",
          })
        )
        .run(
          HtmlCommand.select(
            AmountField,
            () => AmountInputMessage.CompletedFieldCommand(),
            { start: regroupedCaret(typed, at, next, separators) }
          )
        );
    },
    RefusedPaste: ($) => $.model,
    // Most keystrokes keep the fit.
    MeasuredFit: ($, fit) =>
      fit.step === $.model.fit.step &&
      fit.droppedDigits === $.model.fit.droppedDigits
        ? $.model
        : $.evolve({ fit }),
    RequestedFocus: ($) => $.set($.model).run(focusField),
    CompletedFieldCommand: ($) => $.model,
  },
  parts: (p, model) => {
    const { value, separators, shrink } = p.props;
    const text = inputText(model.draft, value, separators);
    const step = shrink ? model.fit.step : "step0";
    return {
      /** The full text, for the hidden copy that measures it. */
      text,
      step,
      /** What the input shows: unfocused, only the fraction digits that fit. */
      shown:
        model.draft === null && shrink
          ? dropFractionDigits(text, separators, model.fit.droppedDigits)
          : text,
      root: p.part("div", (b) =>
        shrink
          ? b.onMount(
              FitAmount().pipe(
                Mount.map((fit) => AmountInputMessage.MeasuredFit(fit))
              )
            )
          : b
      ),
      input: p.part("input", (b) =>
        b
          .ref(AmountField)
          .on("focus", AmountInputMessage.FocusedAmount())
          .on("blur", AmountInputMessage.BlurredAmount())
          .on("input", ({ value: edited, inputType, selectionStart }) =>
            AmountInputMessage.EditedAmount({
              value: edited,
              inputType,
              caret: selectionStart,
            })
          )
          .on(
            "paste",
            ({ text: pasted }) =>
              isMisgroupedPaste(pasted, separators)
                ? AmountInputMessage.RefusedPaste()
                : undefined,
            { preventDefault: true }
          )
      ),
    };
  },
});

/**
 * The amount field, in the `display` type role with tabular figures. Typing
 * accepts only an amount in the Widget language's separators, refusing text
 * that reads as another language's decimal separator, and the value stays
 * exact: it goes in and out as a decimal string (ADR 0006). The integer part
 * stays grouped while typing, the caret keeping its place among the digits.
 * As the amount fills the input its type steps down 32 → 28 → 24 → 20; an
 * unfocused amount that still does not fit, such as a full-precision Max,
 * shows only as many fraction digits as fit, rounded down but never to zero.
 * The value is unchanged and focusing shows it in full. A component: it owns
 * the typed text, the caret and the fit; its caller owns the value.
 */
export const AmountInput = <M>(
  h: Html.H<M>,
  {
    key = "amount",
    value,
    onChange,
    separators,
    label,
    invalid = false,
    disabled = false,
    onBlur,
    shrink = true,
    testId,
    focusRequest = 0,
    field,
  }: Readonly<{
    /** Tells sibling amounts apart under one parent. */
    key?: string;
    /**
     * The amount as a decimal string (ASCII digits, at most one `.`), or
     * `""` for none. It is never read as a JavaScript `number`.
     */
    value: string;
    /** What each amount typed sends, as a decimal string; `""` once cleared. */
    onChange: (value: string) => M;
    /** The Widget language's separators, which typing and display use. */
    separators: AmountSeparators;
    /** Names the input, unless a `Field` label does. */
    label?: string | undefined;
    /**
     * Marks the amount invalid: announced as such, with a brief shake when
     * it becomes so. The amount keeps its text color; the message that says
     * why carries the danger tone.
     */
    invalid?: boolean;
    /** Also disabled by an enclosing disabled `Field`. */
    disabled?: boolean;
    onBlur?: NoInfer<M> | undefined;
    /** Steps the type down as the amount fills the input. On by default. */
    shrink?: boolean;
    /** Renders as the input's `data-testid`. */
    testId?: string | undefined;
    /**
     * Each new value above zero focuses the input, such as when a prompt
     * elsewhere on the page asks for an amount. Zero never does.
     */
    focusRequest?: number;
    /** The enclosing `Field`'s slot. */
    field?: FieldSlot | undefined;
  }>
) => {
  const off = disabled || field?.disabled === true;
  const marked = invalid || field?.invalid === true;
  return AmountEditor(h, {
    key,
    props: { value, separators, disabled: off, shrink, focusRequest },
    onEmit: {
      Changed: (event) => onChange(event.value),
      Blurred: () => onBlur,
    },
    view: (amountInput) => {
      const own = amountInput.input(
        h.input
          .attrs({
            type: "text",
            inputmode: "decimal",
            autocomplete: "off",
            autocorrect: "off",
            spellcheck: "false",
            maxlength: "79",
            placeholder: "0",
            "aria-label": label,
            "aria-invalid": marked ? "true" : undefined,
            "data-testid": testId,
          })
          .pipe(sx([styles.input, stepStyles[amountInput.step]]))
      );
      return amountInput
        .root(h.div.pipe(sx([styles.root, marked && styles.invalid])))
        .children(
          Input(h, {
            element: field === undefined ? own : field.control(own),
            props: { value: amountInput.shown, disabled: off },
          }),
          shrink &&
            h.span
              .attrs({ "aria-hidden": "true", "data-measure": "text" })
              .pipe(sx([styles.measure, stepStyles.step0]))
              .children(amountInput.text === "" ? "0" : amountInput.text),
          shrink &&
            h.span
              .attrs({ "aria-hidden": "true", "data-measure": "digit" })
              .pipe(sx([styles.measure, stepStyles.step0]))
              .children("0")
        );
    },
  });
};

const styles = stylex.create({
  root: {
    display: "flex",
    flexGrow: 1,
    position: "relative",
    minWidth: 0,
  },
  // Respects reduced motion: the motion token's duration is then zero.
  invalid: {
    animationDuration: motion.fast,
    animationIterationCount: 3,
    animationName: shake,
    animationTimingFunction: motion.easing,
  },
  // Draws no focus mark of its own: the panel framing it edges in the accent
  // while it is focused, and the caret marks the place.
  input: {
    margin: 0,
    padding: 0,
    borderRadius: 0,
    borderStyle: "none",
    backgroundColor: "transparent",
    color: {
      default: color.text,
      // An invalid amount keeps its color: the field's error carries the tone.
      ":disabled": color.textMuted,
    },
    flexGrow: 1,
    fontFamily: font.figure,
    fontVariantNumeric: "tabular-nums",
    fontWeight: figureWeight.display,
    letterSpacing: tracking.display,
    lineHeight: lineHeight.display,
    outlineStyle: "none",
    minWidth: 0,
    "::placeholder": { color: color.textMuted },
  },
  // An off-screen copy of the text at the first step, measured to pick one.
  measure: {
    fontFamily: font.figure,
    fontVariantNumeric: "tabular-nums",
    fontWeight: figureWeight.display,
    letterSpacing: tracking.display,
    pointerEvents: "none",
    position: "absolute",
    visibility: "hidden",
    whiteSpace: "pre",
    right: "100%",
  },
});

const stepStyles = stylex.create({
  step0: { fontSize: displayShrinkSize.step0 },
  step1: { fontSize: displayShrinkSize.step1 },
  step2: { fontSize: displayShrinkSize.step2 },
  step3: { fontSize: displayShrinkSize.step3 },
});
