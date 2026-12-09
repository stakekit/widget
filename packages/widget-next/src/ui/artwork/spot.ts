import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { toneSoftStyles } from "../components/tone-styles.ts";
import type { FixedIconName } from "../icons/glyphs.ts";
import { Icon } from "../primitives/icon.ts";
import { sx } from "../sx.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { spotSize } from "../tokens/size.stylex.ts";

const toneStyles = {
  neutral: toneSoftStyles.neutral,
  accent: toneSoftStyles.accent,
  warning: toneSoftStyles.warning,
  danger: toneSoftStyles.danger,
} as const;

export type SpotOptions = Readonly<{
  /** The icon the spot draws, from the Design System's set. */
  icon: FixedIconName;
  /**
   * `neutral` for what is empty or informational, `accent` to draw the eye
   * in the preset's accent, `warning` and `danger` for what went wrong.
   */
  tone?: keyof typeof toneStyles;
  /**
   * `md` heads a message in a page section; `lg` heads a dialog or a notice
   * that fills the Widget, in a soft halo.
   */
  size?: "md" | "lg";
}>;

/**
 * A flat spot illustration: one icon of the set on a disc in a tone's soft
 * tint, drawn in the tone's color, so it follows the Color Roles of every
 * preset and color scheme. It is decorative and hidden from assistive
 * technology; the message beside it carries the meaning.
 */
export const Spot = <M>(
  h: Html.H<M>,
  { icon, tone = "neutral", size = "md" }: SpotOptions
) => {
  const disc = h.span
    .attr("aria-hidden", "true")
    .pipe(sx([styles.disc, sizeStyles[size], toneStyles[tone]]))
    .children(Icon(h, { name: icon, size: size === "lg" ? "xl" : "lg" }));
  if (size === "md") return disc;
  return h.span
    .attr("aria-hidden", "true")
    .pipe(sx(styles.halo))
    .children(h.span.pipe(sx([styles.haloRing, toneStyles[tone]])), disc);
};

const styles = stylex.create({
  disc: {
    borderRadius: radius.pill,
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    justifyContent: "center",
    position: "relative",
  },
  halo: {
    alignItems: "center",
    display: "flex",
    flexShrink: 0,
    justifyContent: "center",
    position: "relative",
    height: spotSize.halo,
    width: spotSize.halo,
  },
  haloRing: {
    inset: 0,
    borderRadius: radius.pill,
    opacity: opacity.halo,
    position: "absolute",
  },
});

const sizeStyles = stylex.create({
  md: { height: spotSize.md, width: spotSize.md },
  lg: { height: spotSize.lg, width: spotSize.lg },
});
