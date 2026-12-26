import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import type { FixedIconName } from "../icons/glyphs.ts";
import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  figureWeight,
  font,
  fontSize,
  fontWeight,
  lineHeight,
  roleWeight,
  tracking,
} from "../tokens/typography.stylex.ts";
import { Icon } from "./icon.ts";
import { InlineIcon } from "./inline-icon.ts";
import { type TextTone, textToneStyles } from "./text-tone.ts";
import type { BodyRole, HeadingRole } from "./type-role.ts";

type HeadingElement = "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
type TextElement = "p" | "span" | "div" | "label" | "strong" | "small";

type CommonOptions = Readonly<{
  /** Meaning through color. Unset inherits the surrounding color. */
  tone?: TextTone;
  /** Overrides the role's weight. */
  weight?: keyof typeof weightStyles;
  /** Tabular figures, so digits line up. `display` and `metric` always are. */
  numeric?: boolean;
  /** One line, cut with an ellipsis. */
  truncate?: boolean;
  /** Aligns the lines, such as `center` under a centered icon. */
  align?: keyof typeof alignStyles;
  /** Breaks a long unbroken run, such as a full-precision amount, anywhere. */
  breakAnywhere?: boolean;
  /**
   * A small icon inline at the start of the first line, in the text's tone,
   * such as `InfoIcon` on an info line. Wrapped lines start under the icon,
   * at the text's own left edge.
   */
  icon?: FixedIconName;
}>;

/** A heading role must name its element; a body role defaults to `span`. */
export type TextOptions = CommonOptions &
  (
    | Readonly<{ variant: HeadingRole; as: HeadingElement | TextElement }>
    | Readonly<{ variant?: BodyRole; as?: TextElement }>
  );

/**
 * Text in one of the type roles. Heading roles require `as`, so a look never
 * decides the document outline. Returns the element's builder: the caller
 * adds the text, after the `icon` when there is one. `TextStrong` and
 * `TextMark` emphasize runs inside it.
 */
export const Text = <M>(
  h: Html.H<M>,
  {
    variant = "body",
    as = "span",
    tone,
    weight,
    numeric = false,
    truncate = false,
    align,
    breakAnywhere = false,
    icon,
  }: TextOptions = {}
) => {
  const text = h
    .el(as)
    .pipe(
      sx([
        styles.root,
        roleStyles[variant],
        tone && textToneStyles[tone],
        weight && weightStyles[weight],
        numeric && styles.numeric,
        truncate && styles.truncate,
        align && alignStyles[align],
        breakAnywhere && styles.breakAnywhere,
      ])
    );
  return icon === undefined
    ? text
    : text.children(
        InlineIcon(h, { variant, gap: 4 }).children(
          Icon(h, { name: icon, size: "sm" })
        )
      );
};

/**
 * Emphasis inside translated copy: it keeps the surrounding role and tone
 * and strengthens the weight.
 */
export const TextStrong = <M>(h: Html.H<M>) =>
  h.strong.pipe(sx(emphasisStyles.strong));

/**
 * A highlighted run inside translated copy, such as a token symbol or an
 * amount the sentence is about.
 */
export const TextMark = <M>(h: Html.H<M>) =>
  h.mark.pipe(sx(emphasisStyles.mark));

/**
 * A line break inside translated copy, where the translation separates
 * lines with `<br0/>`: the `br0` part of a `RichText`.
 */
export const TextBreak = <M>(h: Html.H<M>) => h.br;

const styles = stylex.create({
  root: {
    margin: 0,
    fontFamily: font.sans,
  },
  // Figures take the figure font, which a preset may set apart.
  numeric: { fontFamily: font.figure, fontVariantNumeric: "tabular-nums" },
  truncate: {
    overflow: "hidden",
    display: "block",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  breakAnywhere: { overflowWrap: "anywhere" },
});

const alignStyles = stylex.create({
  start: { textAlign: "start" },
  center: { textAlign: "center" },
  end: { textAlign: "end" },
});

// A title is a step heavier than a heading, so the two read apart.
const roleStyles = stylex.create({
  display: {
    fontFamily: font.figure,
    fontSize: fontSize.display,
    fontVariantNumeric: "tabular-nums",
    fontWeight: figureWeight.display,
    letterSpacing: tracking.display,
    lineHeight: lineHeight.display,
  },
  title: {
    fontSize: fontSize.title,
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.title,
  },
  heading: {
    fontSize: fontSize.heading,
    fontWeight: roleWeight.heading,
    lineHeight: lineHeight.heading,
  },
  metric: {
    fontFamily: font.figure,
    fontSize: fontSize.metric,
    fontVariantNumeric: "tabular-nums",
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.metric,
  },
  body: {
    fontSize: fontSize.body,
    fontWeight: fontWeight.regular,
    lineHeight: lineHeight.body,
  },
  label: {
    fontSize: fontSize.label,
    fontWeight: fontWeight.medium,
    lineHeight: lineHeight.label,
  },
  caption: {
    fontSize: fontSize.caption,
    fontWeight: fontWeight.regular,
    lineHeight: lineHeight.caption,
  },
  overline: {
    fontSize: fontSize.overline,
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.overline,
    textTransform: "uppercase",
  },
});

const emphasisStyles = stylex.create({
  strong: { fontWeight: fontWeight.semibold },
  mark: {
    borderRadius: radius.badge,
    paddingInline: space[4],
    backgroundColor: color.accentSoft,
    boxDecorationBreak: "clone",
    color: color.text,
  },
});

const weightStyles = stylex.create({
  regular: { fontWeight: fontWeight.regular },
  medium: { fontWeight: fontWeight.medium },
  semibold: { fontWeight: fontWeight.semibold },
});
