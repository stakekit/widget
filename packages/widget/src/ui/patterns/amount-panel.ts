import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";

import type { AmountSeparators } from "../components/amount-input-text.ts";
import { AmountInput } from "../components/amount-input.ts";
import { Card } from "../components/card.ts";
import { Chip } from "../components/chip.ts";
import { ExpandableAmount } from "../components/expandable-amount.ts";
import { Field } from "../components/field.ts";
import { hitAreaStyles } from "../components/hit-area.ts";
import { Skeleton } from "../components/skeleton.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { focusRing } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { lineHeight } from "../tokens/typography.stylex.ts";

/**
 * A muted line under the panel. `text` is null while what it says loads:
 * a placeholder holds the line's place so the layout below stays still.
 */
export type AmountPanelNote = Readonly<{
  /** Stable across the line's states, so it keeps its place. */
  id: string;
  text: string | null;
}>;

/** A press the panel offers: what it says and what it sends. */
type Fill<M> = Readonly<{ label: string; onPress: NoInfer<M> }>;

/** The balance the amount draws on, at the foot beside the chips. */
export type AmountPanelBalance<M> = Readonly<{
  /** The formatted balance, such as "12.5 ETH available". */
  short: string;
  /**
   * The balance at full precision, such as "12.534217 ETH available"; set, a
   * tap on the balance toggles between the two, the caller holding which.
   */
  full?:
    | Readonly<{ text: string; expanded: boolean; onToggle: NoInfer<M> }>
    | undefined;
  /**
   * Fills in the balance as the amount, as some hosts expect: a tap on the
   * balance sends `onPress` in place of the precision toggle, and `label`,
   * such as "Max", adds what it does to the balance's name.
   */
  fill?: Fill<M> | undefined;
  /**
   * A chip after the balance, such as "Reveal" for a confidential balance
   * still masked, or "Hide" once it shows.
   */
  action?: (Fill<M> & Readonly<{ disabled?: boolean | undefined }>) | undefined;
}>;

export type AmountPanelOptions<M> = Readonly<{
  /** Tells sibling panels apart under one parent; names its ids. */
  key?: string;
  /** Names the amount, such as "Stake". */
  label: string;
  /**
   * Where the label shows: inside the panel over the amount, or above the
   * panel as the section's title. Either way it names the amount.
   */
  labelPlacement?: "inside" | "above";
  /**
   * The title above the panel is still resolving, such as while a yield
   * loads: a placeholder holds its place so a fallback name never flashes.
   * The label still names the amount to assistive technology.
   */
  labelPending?: boolean;
  /** The amount as a decimal string, or `""` for none. */
  value: string;
  /** What each amount typed sends, as a decimal string. */
  onChange: (value: string) => M;
  /** The Widget language's separators. */
  separators: AmountSeparators;
  /** How to enter an amount when pasted text was ambiguous or malformed. */
  pasteError: string;
  /**
   * The token beside the amount: a `PickerTrigger`, or a `SelectSheet` whose
   * trigger is one.
   */
  token: View.Input<M>;
  /**
   * The amount's formatted fiat value, such as "$1,204.50", or a zero value
   * for an empty amount. Its line stays even when empty, such as without a
   * price, so typing an amount never moves the panel.
   */
  fiatValue: string;
  /**
   * The fiat value is still loading, such as while prices load: a
   * placeholder holds its place while the rest of the panel shows.
   */
  fiatValueLoading?: boolean;
  balance?: AmountPanelBalance<M> | undefined;
  /**
   * The amount's minimum, such as "Min 0.01 ETH", leading the limits at the
   * end of the line under the amount. With `fill`, the minimum is a button
   * that fills it in, `fill.label` saying what a tap does.
   */
  minimum?: Readonly<{ text: string; fill?: Fill<M> | undefined }> | undefined;
  /**
   * The other formatted limits, such as "Max 10 ETH", after the minimum at
   * the end of the line under the amount: the helper, which stays in view
   * and in its own tone beside any error. A missed limit is said by `error`.
   */
  limits?: string | undefined;
  /**
   * Why the amount cannot be used, such as "Insufficient balance", at the
   * start of the line under the amount: it marks the amount invalid,
   * describes it, and edges the panel in the danger tone.
   */
  error?: string | undefined;
  /**
   * Why no amount can be used yet, said before one is typed, such as "You
   * need at least 1 ETH to stake", in the error's place in the warning tone.
   * It describes the amount without marking it invalid; an error wins.
   */
  warning?: string | undefined;
  /**
   * Marks the amount invalid without an `error` to show, such as an empty
   * amount after a submit; the panel edges in the danger tone.
   */
  invalid?: boolean;
  /** The "Max" chip, which fills in the most the user can use. */
  max?: (Fill<M> & Readonly<{ disabled?: boolean | undefined }>) | undefined;
  /**
   * Muted lines under the panel about what using the amount costs, such as
   * "Network fee ≈ 0.0003 ETH ($0.52)" or what Max keeps aside for it.
   */
  notes?: ReadonlyArray<AmountPanelNote>;
  disabled?: boolean;
  onBlur?: NoInfer<M> | undefined;
  /** Steps the amount's type down as it fills the input. On by default. */
  shrink?: boolean;
  /**
   * Render as the `data-testid` of the panel, the amount, the minimum and the
   * "Max" chip.
   */
  testIds?:
    | Readonly<{
        root?: string | undefined;
        input?: string | undefined;
        minimum?: string | undefined;
        max?: string | undefined;
      }>
    | undefined;
  /** Each new value above zero focuses the amount; zero never does. */
  focusRequest?: number;
}>;

/**
 * Where a user enters an amount of a token: the labelled amount beside the
 * token; under it, one line with what is wrong at its start (an error, or a
 * warning before any amount is typed) and the limits as its helper at its
 * end, the minimum able to fill itself in; and at the foot its fiat value,
 * the balance and a "Max" chip. Under the panel, muted notes say what using
 * the amount costs. While the amount is invalid the panel edges in the
 * danger tone; focus still edges it in the accent.
 */
export const AmountPanel = <M>(
  h: Html.H<M>,
  {
    key = "amount-panel",
    label,
    labelPlacement = "inside",
    labelPending = false,
    value,
    onChange,
    separators,
    pasteError,
    token,
    fiatValue,
    fiatValueLoading = false,
    balance,
    minimum,
    limits,
    error,
    warning,
    max,
    notes = [],
    invalid = false,
    disabled = false,
    onBlur,
    shrink = true,
    testIds,
    focusRequest = 0,
  }: AmountPanelOptions<M>
) => {
  const amountInvalid = invalid || error !== undefined;
  // What a tap on the minimum does describes the minimum, outside the
  // limits' text, so it never describes the amount too.
  const fillHintId = `${key}-minimum-fill`;
  const limitsLine: View.Input<M> =
    minimum === undefined
      ? limits
      : [
          minimum.fill === undefined
            ? minimum.text
            : KitButton(h, {
                props: { disabled },
                onPress: minimum.fill.onPress,
              })
                .attrs({
                  "aria-describedby": fillHintId,
                  "data-testid": testIds?.minimum,
                })
                .pipe(sx([styles.fill, styles.link, hitAreaStyles.coarse]))
                .children(minimum.text),
          limits !== undefined && ` / ${limits}`,
        ];
  const panel = AmountInput(h, {
    key: `${key}-amount`,
    label: labelPlacement === "above" ? label : undefined,
    value,
    onChange,
    separators,
    invalid: amountInvalid,
    disabled,
    shrink,
    focusRequest,
    onBlur,
    testId: testIds?.input,
    frame: (input, refusedPaste) =>
      Card(h, {
        variant: "field",
        padding: 16,
        focusEdge: true,
        invalid: amountInvalid || refusedPaste,
        testId: testIds?.root,
      }).children(
        Stack(h, { gap: 8 }).children(
          Field(h, {
            key: `${key}-field`,
            label: labelPlacement === "inside" ? label : undefined,
            disabled,
            description: limitsLine,
            descriptionAtEnd: true,
            error: refusedPaste ? pasteError : error,
            warning,
            input: (field) =>
              Stack(h, { direction: "row", align: "center", gap: 12 }).children(
                input(field),
                token
              ),
          }),
          minimum?.fill !== undefined &&
            VisuallyHidden(h)
              .attr("id", fillHintId)
              .children(minimum.fill.label),
          Stack(h, {
            direction: "row",
            align: "center",
            justify: "between",
            gap: 8,
            wrap: true,
          }).children(
            h.span
              .attr("aria-busy", fiatValueLoading ? "true" : undefined)
              .pipe(sx(styles.fiatLine))
              .children(
                fiatValueLoading
                  ? h.span
                      .pipe(sx(styles.pendingFiat))
                      .children(
                        Skeleton(h, { shape: "line", variant: "caption" })
                      )
                  : Text(h, {
                      variant: "caption",
                      tone: "muted",
                      numeric: true,
                    }).children(fiatValue)
              ),
            (balance !== undefined || max !== undefined) &&
              Stack(h, { direction: "row", align: "center", gap: 8 }).children(
                balance !== undefined &&
                  Text(h, {
                    variant: "caption",
                    tone: "muted",
                    numeric: true,
                  }).children(balanceAmount(h, balance, disabled)),
                balance?.action !== undefined &&
                  Chip(h, {
                    label: balance.action.label,
                    onPress: balance.action.onPress,
                    disabled: disabled || (balance.action.disabled ?? false),
                  }),
                max !== undefined &&
                  Chip(h, {
                    label: max.label,
                    onPress: max.onPress,
                    testId: testIds?.max,
                    disabled: disabled || (max.disabled ?? false),
                  })
              )
          )
        )
      ),
  });

  const notesBlock =
    notes.length > 0 &&
    Stack(h, { gap: 4 }).children(
      ...notes.map((note) =>
        note.text === null
          ? h.span
              .key(note.id)
              .pipe(sx(styles.pendingNote))
              .children(Skeleton(h, { shape: "line", variant: "caption" }))
          : Text(h, { variant: "caption", tone: "muted", numeric: true })
              .key(note.id)
              .children(note.text)
      )
    );

  if (labelPlacement === "inside" && notesBlock === false) return panel;

  // The title shows above the panel; the amount names itself with the same
  // text, so the title reads once, as the section's heading.
  return Stack(h, { gap: 8 }).children(
    labelPlacement === "above" &&
      h.span
        .pipe(sx(labelPending && styles.pendingTitle))
        .children(
          labelPending
            ? Skeleton(h, { shape: "line" })
            : Text(h, { weight: "medium" }).children(label)
        ),
    panel,
    notesBlock
  );
};

/** The balance's figure: filling it in, toggling its precision, or as is. */
const balanceAmount = <M>(
  h: Html.H<M>,
  balance: AmountPanelBalance<M>,
  disabled: boolean
): View.Input<M> => {
  if (balance.fill !== undefined) {
    return KitButton(h, {
      props: { disabled },
      onPress: balance.fill.onPress,
    })
      .attr(
        // The name starts with the text shown, then says what a tap does.
        "aria-label",
        `${balance.short}, ${balance.fill.label}`
      )
      .pipe(sx([styles.fill, hitAreaStyles.coarse]))
      .children(balance.short);
  }
  if (balance.full === undefined) return balance.short;
  return ExpandableAmount(h, {
    short: balance.short,
    full: balance.full.text,
    expanded: balance.full.expanded,
    onToggle: balance.full.onToggle,
  });
};

const styles = stylex.create({
  fiatLine: { display: "flex", minHeight: lineHeight.caption },
  pendingFiat: { display: "block", width: space[64] },
  // A placeholder note about as wide as a short fee line.
  pendingNote: {
    display: "block",
    width: `calc(${space[64]} * 2 + ${space[32]})`,
  },
  // A placeholder title about as wide as a short yield type name.
  pendingTitle: {
    display: "block",
    width: `calc(${space[64]} + ${space[32]})`,
  },
  // Reads as the balance text it is, as `ExpandableAmount` does.
  fill: {
    margin: 0,
    padding: 0,
    borderRadius: radius.badge,
    borderStyle: "none",
    backgroundColor: "transparent",
    color: "inherit",
    cursor: { default: "pointer", ":disabled": "not-allowed" },
    fontFamily: "inherit",
    fontSize: "inherit",
    fontWeight: "inherit",
    lineHeight: "inherit",
    outlineColor: color.focusRing,
    outlineOffset: focusRing.offset,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: focusRing.width,
    textAlign: "inherit",
  },
  // The minimum that fills itself in: in the accent and underlined, as
  // `ExternalLink` is, so it reads as tappable without relying on color.
  link: {
    textDecoration: {
      default: "underline",
      ":disabled": "none",
      ":hover": "none",
    },
    color: { default: color.accentText, ":disabled": color.textMuted },
  },
});
