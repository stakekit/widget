import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { type ButtonElement, Button as KitButton } from "effect/ui/kit";

import { TokenAvatar } from "../components/avatar.ts";
import { pickerTriggerAttrs } from "../components/button.ts";
import { focusRingStyles } from "../components/focus-ring.ts";
import { hitAreaStyles } from "../components/hit-area.ts";
import { Icon } from "../primitives/icon.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { pickerTrigger } from "../tokens/picker-trigger.stylex.ts";
import { presentationMarker } from "../tokens/presentation.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { pickerTriggerHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { font } from "../tokens/typography.stylex.ts";
import type { TokenLogo } from "./token.ts";

export type PickerTriggerOptions<M> = Readonly<{
  /**
   * The trigger's text and name: the chosen item's, such as a token's
   * symbol, or the action it opens, such as "Change".
   */
  label: string;
  /**
   * The chosen item's logo, before the label; its fallback shows the label's
   * initials. Unset, the label stands alone.
   */
  logo?: Omit<TokenLogo, "name"> | undefined;
  /**
   * An account address: draws the account's generated avatar in place of a
   * logo, as in a wallet's account trigger. `label` stays the text.
   */
  account?: string | undefined;
  /**
   * Shows the choice without a caret or a button, when there is nothing
   * else to choose. `onPress` and `disabled` then do not apply.
   */
  readOnly?: boolean;
  /**
   * `md`, the default, is the touch-sized pill beside an amount, raised off
   * its panel. `sm` and `tabs` are a wallet header's network or account pill,
   * filled like a pill `Tabs` list to stand off the frame: `sm` as tall as a
   * small control, `tabs` as tall as the list it sits beside.
   */
  size?: keyof typeof sizeStyles;
  /** The SelectSheet's key, or the name used for its Modal's `h.id`. */
  pickerKey?: string;
  /** What a press sends, such as opening its picker. */
  onPress?: NoInfer<M> | undefined;
  disabled?: boolean;
  /** Renders as the trigger's `data-testid`. */
  testId?: string | undefined;
  /**
   * The caller's `h.button`, to stack a kit part on it, such as a popover
   * trigger. `h.button` when left out.
   */
  element?: ButtonElement<M> | undefined;
}>;

/**
 * What opens a picker, such as a `SelectSheet` or a wallet's `Modal`: the
 * chosen token beside an amount, with its logo and network badge, on a
 * raised pill; the chosen network or account in a wallet header; or, with
 * no logo, the action that changes a choice shown beside it ("Change"). As a
 * button it shows a caret.
 */
export const PickerTrigger = <M>(
  h: Html.H<M>,
  {
    label,
    logo,
    account,
    readOnly = false,
    size = "md",
    pickerKey,
    onPress,
    disabled = false,
    testId,
    element,
  }: PickerTriggerOptions<M>
) => {
  const avatarSize = size === "md" ? "control" : "sm";
  // The smaller sizes are filled flat rather than raised.
  const flat = size !== "md";
  const labelOnly = account === undefined && logo === undefined;
  const avatar =
    account === undefined
      ? logo !== undefined &&
        TokenAvatar(h, {
          ...logo,
          name: label,
          size: avatarSize,
          decorative: true,
        })
      : TokenAvatar(h, { account, size: avatarSize });
  const content = [
    avatar,
    size === "md"
      ? Text(h, {
          variant: "heading",
          as: "span",
          weight: "semibold",
          truncate: true,
        }).children(label)
      : Text(h, { as: "span", weight: "semibold", truncate: true }).children(
          label
        ),
  ];

  if (readOnly) {
    return h.span
      .attr("data-testid", testId)
      .pipe(
        sx([
          styles.root,
          sizeStyles[size],
          labelOnly && styles.labelOnly,
          styles.readOnly,
          flat && styles.flat,
        ])
      )
      .children(...content);
  }

  return KitButton(h, { element, props: { disabled }, onPress })
    .attrs({ ...pickerTriggerAttrs(h, pickerKey), "data-testid": testId })
    .pipe(
      sx([
        styles.root,
        sizeStyles[size],
        labelOnly && styles.labelOnly,
        styles.button,
        flat && styles.flat,
        // A header pill is shorter than a finger; the amount's pill is not.
        flat && hitAreaStyles.coarse,
        focusRingStyles.visible,
      ])
    )
    .children(
      ...content,
      Icon(h, { name: "CaretDownIcon", size: "sm", tone: "muted" })
    );
};

// Raised off the card it sits in (`pickerTrigger`, which a preset can set
// flat in its card), except under the `elevated` surface style: there the
// card itself is raised, so the trigger fills with `surface` and edges in
// `border` instead (a dark raised card can share its fill), keeping
// elevation to one level. Every enabled trigger tints on hover.
const styles = stylex.create({
  root: {
    margin: 0,
    borderColor: {
      default: "transparent",
      [stylex.when.ancestor(
        '[data-sk-surface-style="elevated"]',
        presentationMarker
      )]: color.border,
    },
    borderRadius: pickerTrigger.radius,
    borderStyle: "solid",
    borderWidth: borderWidth.thin,
    gap: space[6],
    paddingBlock: 0,
    alignItems: "center",
    backgroundColor: {
      default: pickerTrigger.fill,
      [stylex.when.ancestor(
        '[data-sk-surface-style="elevated"]',
        presentationMarker
      )]: color.surface,
    },
    boxShadow: {
      default: pickerTrigger.shadow,
      [stylex.when.ancestor(
        '[data-sk-surface-style="elevated"]',
        presentationMarker
      )]: "none",
    },
    boxSizing: "border-box",
    color: color.text,
    display: "inline-flex",
    flexShrink: 0,
    fontFamily: font.sans,
    paddingInlineEnd: space[12],
    paddingInlineStart: space[4],
    maxWidth: "100%",
    minWidth: 0,
  },
  // With no avatar the label sits as far in as a button's.
  labelOnly: { paddingInlineStart: space[12] },
  readOnly: { cursor: "default" },
  button: {
    appearance: "none",
    // The hover rule's `:not(:disabled)` outranks the ancestor condition.
    backgroundColor: {
      default: pickerTrigger.fill,
      ":hover:not(:disabled)": color.surfaceHover,
      [stylex.when.ancestor(
        '[data-sk-surface-style="elevated"]',
        presentationMarker
      )]: color.surface,
    },
    color: color.text,
    cursor: { default: "pointer", ":disabled": "not-allowed" },
    opacity: { default: 1, ":disabled": opacity.disabled },
    paddingInlineEnd: space[8],
    transform: {
      default: "none",
      ":active:not(:disabled)": motion.press,
    },
    transitionDuration: motion.fast,
    transitionProperty: "background-color, opacity, transform",
    transitionTimingFunction: motion.easing,
  },
  // Filled like a pill tabs list rather than raised: a raised pill is white
  // on a white frame in light. Under the `outlined` surface style it is
  // outlined instead, white with a thin edge, like its cards. Only a button,
  // which can be enabled, tints on hover. It rounds as the other pill
  // controls do, not as the trigger beside an amount.
  flat: {
    borderColor: {
      default: "transparent",
      [stylex.when.ancestor(
        '[data-sk-surface-style="outlined"]',
        presentationMarker
      )]: color.border,
    },
    borderRadius: radius.pillControl,
    backgroundColor: {
      default: color.surface,
      ":enabled:hover": color.surfaceHover,
      [stylex.when.ancestor(
        '[data-sk-surface-style="outlined"]',
        presentationMarker
      )]: color.surfaceRaised,
    },
    boxShadow: "none",
    // A header pill gives way, its name truncating, so one row holds them.
    flexShrink: 1,
  },
});

// A header pill holds its logo and its caret 8px in from either edge.
const sizeStyles = stylex.create({
  sm: {
    paddingInlineEnd: space[8],
    paddingInlineStart: space[8],
    height: pickerTriggerHeight.sm,
  },
  tabs: {
    paddingInlineEnd: space[8],
    paddingInlineStart: space[8],
    height: pickerTriggerHeight.tabs,
  },
  md: {
    gap: space[8],
    paddingInlineStart: space[6],
    height: pickerTriggerHeight.md,
  },
});
