import * as stylex from "@stylexjs/stylex";
import { Effect, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema, type View } from "effect/ui";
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
  dropFractionDigits,
  pasteAmount,
  toAmountText,
  typeAmount,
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
const Draft = Schema.Struct({
  text: Schema.String,
  separators: Separators,
  /** Until the first edit: the length of the text focus found in the input. */
  foundLength: Schema.optional(Schema.Number),
});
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

/** What the input shows: unfocused, only the fraction digits that fit. */
const shownText = (
  { draft, fit }: { readonly draft: Draft | null; readonly fit: Fit },
  {
    value,
    separators,
    shrink,
  }: {
    readonly value: string;
    readonly separators: AmountSeparators;
    readonly shrink: boolean;
  }
) => {
  const text = inputText(draft, value, separators);
  return draft === null && shrink
    ? dropFractionDigits(text, separators, fit.droppedDigits)
    : text;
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

const AmountEdit = UiSchema.TaggedEnum({
  Typed: {
    value: Schema.String,
    inputType: Schema.String,
    caret: Schema.Number,
    composition: Schema.optional(Schema.String),
  },
  Pasted: { text: Schema.String, start: Schema.Number, end: Schema.Number },
});

// Unlike `input`, Effect UI's paste and compositionend payloads don't carry
// the selection. Read it synchronously, before the browser edits or blurs.
//
// On focus the full text replaces the shortened one, and Effect UI keeps the
// selection's offsets. A selection to the end (Tab's, in Chromium) would then
// miss the digits that appear, and they would follow whatever is typed. New
// args arrive with the commit that writes the full text, before the next key.
const AmountSelection = Mount.makeStream(
  "AmountSelection",
  { args: { foundLength: Schema.optional(Schema.Number) } },
  (input: HTMLInputElement, _args, changes) =>
    Stream.callback<typeof AmountEdit.Type>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const listeners = new AbortController();
          const { signal } = listeners;
          input.addEventListener(
            "paste",
            (event) => {
              if (event.defaultPrevented || input.disabled) return;
              event.preventDefault();
              const start = input.selectionStart ?? input.value.length;
              Queue.offerUnsafe(
                queue,
                AmountEdit.Pasted({
                  text: event.clipboardData?.getData("text/plain") ?? "",
                  start,
                  end: input.selectionEnd ?? start,
                })
              );
            },
            { signal }
          );
          input.addEventListener(
            "compositionend",
            (event) => {
              Queue.offerUnsafe(
                queue,
                AmountEdit.Typed({
                  value: input.value,
                  inputType: "insertCompositionText",
                  composition: event.data,
                  caret: input.selectionStart ?? input.value.length,
                })
              );
            },
            { signal }
          );
          return listeners;
        }),
        (listeners) => Effect.sync(() => listeners.abort())
      ).pipe(
        Effect.andThen(
          Stream.runForEach(changes, ({ foundLength }) =>
            Effect.sync(() => {
              if (
                input.selectionStart !== input.selectionEnd &&
                input.selectionEnd === foundLength
              ) {
                input.selectionEnd = input.value.length;
              }
            })
          )
        )
      )
    )
);

const AmountInputMessage = UiSchema.TaggedEnum({
  FocusedAmount: {},
  BlurredAmount: {},
  EditedAmount: { edit: AmountEdit },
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
    refusedPaste: Schema.Boolean,
    // A final input can repeat the IME's unformatted text after our rewrite.
    composed: Schema.NullOr(Schema.String),
    fit: Fit,
  }),
  message: AmountInputMessage,
  events: AmountInputEvents,
}).make({
  init: ($) => {
    const model = {
      draft: null,
      refusedPaste: false,
      composed: null,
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
          foundLength: shownText($.model, $.props).length,
        },
      }),
    BlurredAmount: ($) =>
      $.evolve({ draft: null, refusedPaste: false, composed: null }).emit(
        AmountInputEvents.Blurred()
      ),
    EditedAmount: ($, { edit }) => {
      const { separators } = $.props;
      const text = inputText($.model.draft, $.props.value, separators);
      // An undo from elsewhere on the page can report the shown text unchanged:
      // taking it as typed would lose the digits that do not fit.
      if (
        edit._tag === "Typed" &&
        (edit.value === text ||
          edit.value === shownText($.model, $.props) ||
          edit.value === $.model.composed)
      ) {
        return $.evolve({ refusedPaste: false, composed: null });
      }
      const next =
        edit._tag === "Pasted"
          ? pasteAmount(text, edit, separators)
          : typeAmount(text, edit, separators);
      if (next === null) {
        return edit._tag === "Pasted"
          ? $.evolve({ refusedPaste: true, composed: null })
          : $.model;
      }
      // An IME commits as the field is left, and its edit arrives after the
      // blur: it changes the amount, and the field shows its owner's value.
      const focused = $.model.draft !== null;
      const updated = $.evolve({
        draft: focused ? { text: next.text, separators } : null,
        refusedPaste: false,
        composed:
          edit._tag === "Typed" && edit.composition !== undefined
            ? edit.value
            : null,
      }).emit(AmountInputEvents.Changed({ value: next.value }));
      // No rewrite: keep the native selection and avoid a command per key.
      if (!focused || (edit._tag === "Typed" && next.text === edit.value)) {
        return updated;
      }
      return updated.run(
        HtmlCommand.select(
          AmountField,
          () => AmountInputMessage.CompletedFieldCommand(),
          { start: next.caret }
        )
      );
    },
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
      refusedPaste: model.refusedPaste,
      /** The full text, for the hidden copy that measures it. */
      text,
      step,
      shown: shownText(model, p.props),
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
          .onMount(
            AmountSelection({ foundLength: model.draft?.foundLength }).pipe(
              Mount.map((edit) => AmountInputMessage.EditedAmount({ edit }))
            )
          )
          .on(
            "input",
            ({ value: edited, inputType, selectionStart, composing }) =>
              composing || inputType === "insertFromComposition"
                ? undefined
                : AmountInputMessage.EditedAmount({
                    edit: AmountEdit.Typed({
                      value: edited,
                      inputType,
                      caret: selectionStart ?? edited.length,
                    }),
                  })
          )
      ),
    };
  },
});

/**
 * The amount field, in the `display` type role with tabular figures. Both
 * decimal keys and unambiguous localized pastes use the Widget's separators
 * for display. The value goes in and out as an exact decimal string
 * (ADR 0006). The integer stays grouped while typing, the caret keeping
 * its place among the digits.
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
    frame,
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
    /** Lets an enclosing panel show a refused paste in its Field's error slot. */
    frame?: (
      input: (field: FieldSlot) => View.Content<M>,
      refusedPaste: boolean
    ) => View.Content<M>;
  }>
) => {
  const off = disabled || field?.disabled === true;
  return AmountEditor(h, {
    key,
    props: { value, separators, disabled: off, shrink, focusRequest },
    onEmit: {
      Changed: (event) => onChange(event.value),
      Blurred: () => onBlur,
    },
    view: (amountInput) => {
      const draw = (slot?: FieldSlot) => {
        const marked = invalid || slot?.invalid === true;
        const own = amountInput.input(
          h.input
            .attrs({
              type: "text",
              inputmode: "decimal",
              autocomplete: "off",
              autocorrect: "off",
              spellcheck: "false",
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
              element: slot === undefined ? own : slot.control(own),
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
      };
      return frame === undefined
        ? draw(field)
        : frame(draw, amountInput.refusedPaste);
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
