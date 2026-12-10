import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { type TextTone, textToneStyles } from "../primitives/text-tone.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { iconSize } from "../tokens/size.stylex.ts";

const spin = stylex.keyframes({
  to: { transform: "rotate(360deg)" },
});

/**
 * A turning ring for work in progress, at an icon size. With `label` it is a
 * status that names the work; without it, it is decorative.
 */
export const Spinner = <M>(
  h: Html.H<M>,
  {
    size = "md",
    tone,
    label,
  }: Readonly<{
    size?: keyof typeof sizeStyles;
    /** Unset draws in the surrounding text color. */
    tone?: TextTone;
    label?: string;
  }> = {}
) =>
  h.span
    .attrs(
      label === undefined
        ? { "aria-hidden": "true" }
        : { role: "status", "aria-label": label }
    )
    .pipe(sx([styles.root, sizeStyles[size], tone && textToneStyles[tone]]));

const styles = stylex.create({
  root: {
    borderColor: "currentColor",
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: borderWidth.thick,
    animationDuration: motion.spin,
    animationIterationCount: "infinite",
    animationName: spin,
    animationTimingFunction: motion.linear,
    boxSizing: "border-box",
    display: "inline-block",
    flexShrink: 0,
    borderRightColor: "transparent",
  },
});

const sizeStyles = stylex.create({
  sm: { height: iconSize.sm, width: iconSize.sm },
  md: { height: iconSize.md, width: iconSize.md },
  lg: { height: iconSize.lg, width: iconSize.lg },
});
