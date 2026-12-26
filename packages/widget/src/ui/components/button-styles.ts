import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { FixedIconName } from "../icons/glyphs.ts";
import { Icon } from "../primitives/icon.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color, pressTint, softControlTint } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { callToAction } from "../tokens/presentation.stylex.ts";
import { controlRadius } from "../tokens/radius.stylex.ts";
import { controlHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";
import { focusRingStyles } from "./focus-ring.ts";
import { hitAreaStyles } from "./hit-area.ts";

type ButtonVariant = keyof typeof buttonVariantStyles;
type ButtonSize = keyof typeof buttonSizeStyles;

/** The look `Button` and a button-look `ExternalLink` share. */
export type ButtonLookOptions = Readonly<{
  /**
   * `dangerOutline` is a secondary button drawn in the danger color, label
   * and edge, for a destructive action beside a secondary one, such as
   * disconnecting. `soft` is the accent text on its soft tint, for an action
   * on a filled surface that a secondary button's fill would vanish into,
   * such as an `ActionCard`'s. `link` is the accent text alone, without a
   * surface or padding, for a small action inside a line of text or at the
   * end of a row, such as "Details"; its size sets only its type.
   */
  variant?: ButtonVariant;
  /** `cta` fills the width at the call-to-action height the Layout asks for. */
  size?: ButtonSize;
  /** An icon before the label. */
  iconStart?: FixedIconName;
  /** An icon after the label. */
  iconEnd?: FixedIconName;
  /**
   * Shares a wrapping row (a `Stack` with `wrap` and `gap: 8`) with one
   * sibling action: each takes half when both labels fit in half, else each
   * takes its own full-width line.
   */
  share?: boolean;
}>;

/**
 * A button's look, for a `button` or an `a`. Its corners follow its size,
 * and under a coarse pointer its hit area reaches a touch target's size
 * whatever its drawn height.
 */
export const buttonLook = ({
  variant = "secondary",
  size = "md",
  share = false,
}: ButtonLookOptions) =>
  sx([
    buttonStyles.root,
    hitAreaStyles.coarse,
    focusRingStyles.visible,
    buttonVariantStyles[variant],
    buttonSizeStyles[size],
    variant === "link" && buttonStyles.linkBox,
    share && buttonStyles.share,
  ]);

/**
 * The label between the optional start and end icons. `iconEndLabel` names
 * the end icon, such as a new-tab marker; unset, the icons are decorative.
 */
export const buttonContent = <M>(
  h: Html.H<M>,
  {
    size = "md",
    iconStart,
    iconEnd,
    iconEndLabel,
    label,
  }: ButtonLookOptions &
    Readonly<{ iconEndLabel?: string; label: View.Input<M> }>
): ReadonlyArray<View.Input<M>> => {
  const iconSize = size === "sm" || size === "md" ? "sm" : "md";
  return [
    iconStart && Icon(h, { name: iconStart, size: iconSize }),
    label,
    iconEnd && Icon(h, { name: iconEnd, size: iconSize, label: iconEndLabel }),
  ];
};

/** A loading button is disabled too, but busy: it keeps its full look. */
const disabledLook = ":is([data-disabled]:not([aria-busy]))";

const buttonStyles = stylex.create({
  root: {
    margin: 0,
    borderColor: "transparent",
    borderStyle: "solid",
    borderWidth: borderWidth.thin,
    gap: space[8],
    paddingBlock: 0,
    textDecoration: "none",
    alignItems: "center",
    boxSizing: "border-box",
    cursor: { default: "pointer", ":is([data-disabled])": "not-allowed" },
    display: "inline-flex",
    fontFamily: font.sans,
    fontWeight: fontWeight.semibold,
    justifyContent: "center",
    opacity: { default: 1, [disabledLook]: opacity.disabled },
    textAlign: "center",
    transform: {
      default: "none",
      ":active:not([data-disabled])": motion.press,
    },
    transitionDuration: motion.fast,
    transitionProperty:
      "background-color, border-color, color, opacity, transform",
    transitionTimingFunction: motion.easing,
    userSelect: "none",
    whiteSpace: "nowrap",
  },
  // Half of the row past an 8px gap, floored at the label's width: a label
  // wider than half breaks the line, and each then grows to fill its own.
  share: {
    flexBasis: `calc(50% - ${space[8]} / 2)`,
    flexGrow: 1,
    minWidth: "max-content",
  },
  // A link-look button sits in a line of text: the size keeps its type and
  // drops its height and padding, which `buttonSizeStyles` would otherwise
  // set after the variant.
  linkBox: {
    paddingInline: 0,
    height: "auto",
  },
});

// A disabled secondary, ghost or danger button keeps its variant's look at
// the disabled opacity. A disabled primary or soft button instead takes a
// neutral fill under a `textMuted` label, as its accent faded to 40% leaves
// the label unreadable on many accents, and the label often carries the
// reason it is disabled ("Enter an amount"). A filled button's fill also
// changes while pressed (`pressTint`), on top of the press scale, which
// reduced motion removes; its hover leaves off while pressed, as the two
// share a specificity and StyleX does not order them.
const buttonVariantStyles = stylex.create({
  primary: {
    backgroundColor: {
      default: color.accent,
      [disabledLook]: color.surfaceHover,
      ":active:not([data-disabled])": `color-mix(in srgb, ${color.accentHover}, ${pressTint.ink} ${pressTint.shade})`,
      ":hover:not([data-disabled], :active)": color.accentHover,
    },
    color: { default: color.onAccent, [disabledLook]: color.textMuted },
    opacity: 1,
  },
  secondary: {
    borderColor: color.borderStrong,
    backgroundColor: {
      default: color.surface,
      ":hover:not([data-disabled])": color.surfaceHover,
    },
    color: color.text,
  },
  ghost: {
    backgroundColor: {
      default: "transparent",
      ":hover:not([data-disabled])": color.surfaceHover,
    },
    color: color.text,
  },
  // The accent text on its soft tint, bounded by a 1px edge of the text mixed
  // into `surface` (`softControlTint`), as the tint alone vanishes into a
  // filled card; hover moves the tint toward the hover surface, as a toned
  // card's does, and a press fills it toward the text.
  soft: {
    borderColor: `color-mix(in srgb, currentColor ${softControlTint.edge}, ${color.surface})`,
    backgroundColor: {
      default: color.accentSoft,
      [disabledLook]: color.surfaceHover,
      ":active:not([data-disabled])": `color-mix(in srgb, currentColor ${pressTint.toneFill}, ${color.accentSoft})`,
      ":hover:not([data-disabled], :active)": `color-mix(in srgb, ${color.accentSoft}, ${color.surfaceHover})`,
    },
    color: { default: color.accentText, [disabledLook]: color.textMuted },
    opacity: 1,
  },
  // Status colors stay text on their soft tint; hover outlines the button,
  // and a press fills the tint toward the text.
  danger: {
    borderColor: {
      default: "transparent",
      ":hover:not([data-disabled])": color.danger,
    },
    backgroundColor: {
      default: color.dangerSoft,
      ":active:not([data-disabled])": `color-mix(in srgb, currentColor ${pressTint.toneFill}, ${color.dangerSoft})`,
    },
    color: color.danger,
  },
  // The danger color on a secondary button's surface; hover tints it softly.
  dangerOutline: {
    borderColor: color.danger,
    backgroundColor: {
      default: color.surface,
      ":hover:not([data-disabled])": color.dangerSoft,
    },
    color: color.danger,
  },
  // The accent text alone; hover underlines it.
  link: {
    textDecoration: {
      default: "none",
      ":hover:not([data-disabled])": "underline",
    },
    backgroundColor: "transparent",
    color: color.accentText,
  },
});

const buttonSizeStyles = stylex.create({
  sm: {
    borderRadius: controlRadius.sm,
    paddingInline: space[12],
    fontSize: fontSize.label,
    lineHeight: lineHeight.label,
    height: controlHeight.sm,
  },
  md: {
    borderRadius: controlRadius.md,
    paddingInline: space[16],
    fontSize: fontSize.body,
    lineHeight: lineHeight.body,
    height: controlHeight.md,
  },
  lg: {
    borderRadius: controlRadius.lg,
    paddingInline: space[20],
    fontSize: fontSize.heading,
    lineHeight: lineHeight.heading,
    height: controlHeight.lg,
  },
  cta: {
    borderRadius: controlRadius.lg,
    paddingInline: space[24],
    fontSize: fontSize.heading,
    lineHeight: lineHeight.heading,
    height: callToAction.height,
    width: "100%",
  },
});
