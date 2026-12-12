import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { type ButtonElement, Button as KitButton } from "effect/ui/kit";

import type { FixedIconName } from "../icons/glyphs.ts";
import { Icon } from "../primitives/icon.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { controlRadius, radius } from "../tokens/radius.stylex.ts";
import { controlHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { pickerTriggerAttrs } from "./button.ts";
import { focusRingStyles } from "./focus-ring.ts";
import { hitAreaStyles } from "./hit-area.ts";

export type IconButtonOptions<M> = Readonly<{
  icon: FixedIconName;
  /** The button's accessible name; it has no visible text. */
  label: string;
  variant?: keyof typeof variantStyles;
  /** `xs` sits inline in a row of text; `sm` and `md` match control heights. */
  size?: keyof typeof sizeStyles;
  /** What a press sends. Unset, a part stacked on it (a trigger) handles it. */
  onPress?: NoInfer<M> | undefined;
  /** The key of the SelectSheet this button opens. */
  pickerKey?: string;
  disabled?: boolean;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
  /**
   * The caller's `h.button`, to stack a kit part on it, such as a popover
   * trigger. `h.button` when left out.
   */
  element?: ButtonElement<M> | undefined;
}>;

/**
 * A button that shows only an icon, such as back, close or info. It must be
 * named with `label`. Its corners follow its size, and under a coarse
 * pointer its hit area reaches a touch target's size whatever its drawn
 * size. Returns the button's builder.
 */
export const IconButton = <M>(
  h: Html.H<M>,
  {
    icon,
    label,
    variant = "ghost",
    size = "sm",
    onPress,
    pickerKey,
    disabled = false,
    testId,
    element,
  }: IconButtonOptions<M>
) =>
  KitButton(h, { element, props: { disabled }, onPress })
    .attrs({
      ...pickerTriggerAttrs(h, pickerKey),
      "aria-label": label,
      "data-testid": testId,
    })
    .pipe(
      sx([
        styles.root,
        hitAreaStyles.coarse,
        focusRingStyles.visible,
        variantStyles[variant],
        sizeStyles[size],
      ])
    )
    .children(Icon(h, { name: icon, size: size === "md" ? "md" : "sm" }));

const styles = stylex.create({
  root: {
    margin: 0,
    padding: 0,
    borderColor: "transparent",
    borderStyle: "solid",
    borderWidth: borderWidth.thin,
    alignItems: "center",
    boxSizing: "border-box",
    cursor: { default: "pointer", ":disabled": "not-allowed" },
    display: "inline-flex",
    flexShrink: 0,
    justifyContent: "center",
    opacity: { default: 1, ":disabled": opacity.disabled },
    transform: { default: "none", ":active:not(:disabled)": motion.press },
    transitionDuration: motion.fast,
    transitionProperty:
      "background-color, border-color, color, opacity, transform",
    transitionTimingFunction: motion.easing,
  },
});

const variantStyles = stylex.create({
  ghost: {
    backgroundColor: {
      default: "transparent",
      ":hover:not(:disabled)": color.surfaceHover,
    },
    color: { default: color.textMuted, ":hover:not(:disabled)": color.text },
  },
  secondary: {
    borderColor: color.borderStrong,
    backgroundColor: {
      default: color.surface,
      ":hover:not(:disabled)": color.surfaceHover,
    },
    color: color.text,
  },
});

const sizeStyles = stylex.create({
  xs: { padding: space[4], borderRadius: radius.badge, borderWidth: 0 },
  sm: {
    borderRadius: controlRadius.sm,
    height: controlHeight.sm,
    width: controlHeight.sm,
  },
  md: {
    borderRadius: controlRadius.md,
    height: controlHeight.md,
    width: controlHeight.md,
  },
});
