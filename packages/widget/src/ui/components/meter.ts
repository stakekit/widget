import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { Meter as KitMeter } from "effect/ui/kit";

import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { forcedColors } from "../tokens/forced-colors.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";

export type MeterOptions = Readonly<{
  /** Tells sibling meters apart under one parent; the label by default. */
  key?: string;
  /** Names the measure, such as "Loan to value". */
  label: string;
  /** Where the measure stands, from `min` to `max`. */
  value: number;
  min?: number;
  max?: number;
  /** The value as the user reads it, formatted, such as "62%". */
  valueText: string;
  /** Meaning through color, such as `warning` near a liquidation threshold. */
  tone?: keyof typeof toneStyles;
  /**
   * A point on the scale drawn as a tick across the track, such as the
   * liquidation threshold. Its label reads out with the value.
   */
  marker?:
    | Readonly<{
        value: number;
        /** Names the point, such as "Liquidation at 86%". */
        label: string;
      }>
    | undefined;
  /** Captions under the track's two ends, such as "Low risk". */
  scale?: Readonly<{ start?: string; end?: string | undefined }>;
  /**
   * `compact` draws only a thin track, for under a row that already shows
   * the label and value, such as "LTV ratio" in a details list; the label and
   * value still read out, and `scale` is not drawn.
   */
  size?: "regular" | "compact";
}>;

const percentOf = (value: number, min: number, max: number) =>
  max === min
    ? 0
    : Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

/**
 * A gauge of a measure within a known range, such as loan to value, on kit
 * `Meter`. It is a `meter` named by its label, and reads out `valueText`.
 * The tone colors the fill and the value alike, so a risk reads the same in
 * both.
 */
export const Meter = <M>(
  h: Html.H<M>,
  {
    key,
    label,
    value,
    min = 0,
    max = 100,
    valueText,
    tone = "accent",
    marker,
    scale,
    size = "regular",
  }: MeterOptions
) =>
  KitMeter(h, {
    key: key ?? `meter:${label}`,
    props: {
      value,
      min,
      max,
      valueText:
        marker === undefined ? valueText : `${valueText}, ${marker.label}`,
    },
    view: (meter) =>
      meter
        .root(h.div)
        .pipe(sx(styles.root))
        .children(
          size === "compact"
            ? VisuallyHidden(h).children(meter.label(h.span).children(label))
            : h.div.pipe(sx(styles.header)).children(
                meter.label(h.span).pipe(sx(styles.label)).children(label),
                h.span
                  .attr("aria-hidden", "true")
                  .pipe(sx([styles.value, valueToneStyles[tone]]))
                  .children(valueText)
              ),
          h.div.pipe(sx(styles.trackFrame)).children(
            meter
              .track(h.div)
              .pipe(sx([styles.track, size === "compact" && styles.thinTrack]))
              .children(
                meter
                  .indicator(h.div)
                  .pipe(sx([styles.indicator, toneStyles[tone]]))
              ),
            marker !== undefined &&
              h.span
                .attr("aria-hidden", "true")
                .pipe(
                  sx([
                    styles.marker,
                    styles.markerPosition(
                      `${percentOf(marker.value, min, max)}%`
                    ),
                  ])
                )
          ),
          scale !== undefined &&
            size === "regular" &&
            h.div
              .pipe(sx(styles.header))
              .children(
                h.span.pipe(sx(styles.scale)).children(scale.start),
                h.span.pipe(sx(styles.scale)).children(scale.end)
              )
        ),
  });

const styles = stylex.create({
  root: {
    gap: space[6],
    display: "flex",
    flexDirection: "column",
    fontFamily: font.sans,
  },
  header: {
    gap: space[8],
    display: "flex",
    justifyContent: "space-between",
  },
  label: {
    color: color.textMuted,
    fontSize: fontSize.label,
    fontWeight: fontWeight.medium,
    lineHeight: lineHeight.label,
  },
  value: {
    color: color.text,
    fontSize: fontSize.label,
    fontVariantNumeric: "tabular-nums",
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.label,
  },
  trackFrame: { position: "relative" },
  // The border role reads on the page and on a card surface alike; under
  // forced colors an outline bounds the track.
  track: {
    borderRadius: radius.pill,
    overflow: "hidden",
    backgroundColor: {
      default: color.borderStrong,
      [forcedColors.active]: forcedColors.canvas,
    },
    forcedColorAdjust: { default: null, [forcedColors.active]: "none" },
    outlineColor: forcedColors.text,
    outlineStyle: { default: "none", [forcedColors.active]: "solid" },
    outlineWidth: borderWidth.thin,
    height: space[8],
  },
  thinTrack: { height: space[4] },
  indicator: {
    borderRadius: radius.pill,
    display: "block",
    transitionDuration: motion.base,
    transitionProperty: "width",
    transitionTimingFunction: motion.easing,
    height: "100%",
  },
  // A tick across the track, taller than it so it reads over the fill.
  marker: {
    borderRadius: radius.pill,
    insetBlock: `calc(-1 * ${space[2]})`,
    backgroundColor: {
      default: color.text,
      [forcedColors.active]: forcedColors.text,
    },
    forcedColorAdjust: { default: null, [forcedColors.active]: "none" },
    position: "absolute",
    transform: "translateX(-50%)",
    width: borderWidth.thick,
  },
  markerPosition: (inset: string) => ({ insetInlineStart: inset }),
  scale: {
    color: color.textMuted,
    fontSize: fontSize.caption,
    lineHeight: lineHeight.caption,
  },
});

// Each tone fills with its text role, the strongest of its hue, or with the
// user's highlight under forced colors.
const toneStyles = stylex.create({
  accent: {
    backgroundColor: {
      default: color.accentText,
      [forcedColors.active]: forcedColors.highlight,
    },
  },
  success: {
    backgroundColor: {
      default: color.success,
      [forcedColors.active]: forcedColors.highlight,
    },
  },
  warning: {
    backgroundColor: {
      default: color.warning,
      [forcedColors.active]: forcedColors.highlight,
    },
  },
  danger: {
    backgroundColor: {
      default: color.danger,
      [forcedColors.active]: forcedColors.highlight,
    },
  },
});

// The value reads in its tone's text role; an accent meter's value stays text.
const valueToneStyles = stylex.create({
  accent: { color: color.text },
  success: { color: color.success },
  warning: { color: color.warning },
  danger: { color: color.danger },
});
