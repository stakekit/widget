import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { Button as KitButton } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { borderWidth, focusRing } from "../tokens/border.stylex.ts";
import { color, softControlTint } from "../tokens/color.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { controlHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";
import { hitAreaStyles } from "./hit-area.ts";

/**
 * A small pill button for a quick action beside a field, such as "Max". With
 * `selected` it toggles and reads as pressed. It is as tall as a small
 * control, and a coarse pointer can tap it from a little around it.
 */
export const Chip = <M>(
  h: Html.H<M>,
  {
    label,
    onPress,
    disabled = false,
    selected,
    testId,
  }: Readonly<{
    label: string;
    onPress: NoInfer<M>;
    disabled?: boolean;
    selected?: boolean;
    /** Renders as the chip's `data-testid`. */
    testId?: string | undefined;
  }>
) =>
  KitButton(h, { props: { disabled }, onPress })
    .attrs({
      "aria-pressed": selected === undefined ? undefined : `${selected}`,
      "data-testid": testId,
    })
    .pipe(sx([styles.root, hitAreaStyles.coarse, selected && styles.selected]))
    .children(label);

const styles = stylex.create({
  root: {
    margin: 0,
    // Its tint nearly matches the card it sits on: a 1px edge of the label
    // mixed into `surface` bounds it (`softControlTint`).
    borderColor: `color-mix(in srgb, currentColor ${softControlTint.edge}, ${color.surface})`,
    borderRadius: radius.pillControl,
    borderStyle: "solid",
    borderWidth: borderWidth.thin,
    paddingBlock: space[2],
    paddingInline: space[12],
    alignItems: "center",
    backgroundColor: color.accentSoft,
    boxSizing: "border-box",
    color: color.accentText,
    cursor: { default: "pointer", ":disabled": "not-allowed" },
    display: "inline-flex",
    fontFamily: font.sans,
    fontSize: fontSize.label,
    fontWeight: fontWeight.semibold,
    justifyContent: "center",
    lineHeight: lineHeight.label,
    opacity: { default: 1, ":disabled": opacity.disabled },
    outlineColor: color.focusRing,
    outlineOffset: focusRing.offset,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: focusRing.width,
    transform: {
      default: "none",
      ":active:not(:disabled)": motion.press,
    },
    transitionDuration: motion.fast,
    transitionProperty:
      "background-color, border-color, color, opacity, transform",
    transitionTimingFunction: motion.easing,
    userSelect: "none",
    whiteSpace: "nowrap",
    minHeight: controlHeight.sm,
  },
  // The ring marks the chosen chip besides its pressed state.
  selected: { borderColor: color.accent },
});
