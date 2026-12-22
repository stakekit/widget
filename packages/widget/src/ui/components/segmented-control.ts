import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { ToggleGroup } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { forcedColors } from "../tokens/forced-colors.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { presentationMarker } from "../tokens/presentation.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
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

/** One choice in a `SegmentedControl` or `ChipGroup`. */
export type ToggleOption<T extends string = string> = Readonly<{
  value: T;
  label: string;
  disabled?: boolean | undefined;
}>;

/**
 * One choice out of a few, side by side, such as a chart period, on kit
 * `ToggleGroup`. Arrow keys move between segments and Enter or Space chooses
 * one; the chosen segment is pressed. One segment is always chosen: pressing
 * the chosen one sends nothing. Under a coarse pointer each segment's hit
 * area grows to a finger's without changing how it looks.
 */
export const SegmentedControl = <M, const T extends string>(
  h: Html.H<M>,
  {
    key = "segmented-control",
    options,
    value,
    onChange,
    label,
    disabled = false,
  }: Readonly<{
    /** Tells sibling controls apart under one parent. */
    key?: string;
    options: ReadonlyArray<ToggleOption<T>>;
    value: NoInfer<T>;
    onChange: (value: T) => M;
    /** Names the group. */
    label: string;
    disabled?: boolean;
  }>
) =>
  ToggleGroup(h, {
    key,
    props: {
      value: [value],
      items: options.map((option) => ({
        value: option.value,
        disabled: option.disabled,
      })),
      disabled,
    },
    onEmit: ({ value: next }) => {
      const chosen = options.find((option) => option.value === next[0]);
      return chosen === undefined ? undefined : onChange(chosen.value);
    },
    view: (group) =>
      group
        .root(h.div)
        .attr("aria-label", label)
        .pipe(sx(styles.group))
        .children(
          ...options.map((option) =>
            group
              .item({ element: h.button, value: option.value })
              .pipe(
                sx([
                  styles.segment,
                  hitAreaStyles.coarse,
                  option.value === value && styles.chosen,
                  focusRingStyles.visible,
                ])
              )
              .children(option.label)
          )
        ),
  });

// It marks its choice the way the tabs do: under the `pill` tabs indicator, a
// raised segment in a filled track; under `underline`, an accent line under
// the chosen label on a bare track. Each underline value sits under the
// ancestor condition inline: StyleX compiles `stylex.when` only where a style
// map uses it.
const styles = stylex.create({
  group: {
    padding: {
      default: space[2],
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: 0,
    },
    borderRadius: {
      default: radius.control,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: 0,
    },
    gap: {
      default: space[2],
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: space[12],
    },
    backgroundColor: {
      default: color.surface,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: "transparent",
    },
    boxSizing: "border-box",
    display: "inline-flex",
    height: controlHeight.sm,
  },
  segment: {
    margin: 0,
    borderRadius: {
      default: radius.controlInner,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: 0,
    },
    borderStyle: "none",
    paddingBlock: 0,
    paddingInline: {
      default: space[12],
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: space[4],
    },
    backgroundColor: "transparent",
    boxShadow: "none",
    color: {
      default: color.textMuted,
      ":hover:not([data-disabled])": color.text,
      ":is([data-pressed])": color.text,
    },
    cursor: { default: "pointer", ":is([data-disabled])": "not-allowed" },
    flexBasis: 0,
    flexGrow: 1,
    fontFamily: font.sans,
    fontSize: fontSize.label,
    fontWeight: fontWeight.medium,
    lineHeight: lineHeight.label,
    opacity: { default: 1, ":is([data-disabled])": opacity.disabled },
    transitionDuration: motion.fast,
    transitionProperty: "background-color, box-shadow, color, opacity",
    transitionTimingFunction: motion.easing,
    whiteSpace: "nowrap",
  },
  // The chosen segment: raised in the pill track, underlined on a bare one,
  // and filled on both under forced colors.
  chosen: {
    backgroundPosition: "bottom",
    backgroundColor: {
      default: color.surfaceRaised,
      [forcedColors.active]: forcedColors.highlight,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: "transparent",
    },
    // A thick accent line along the bottom, painted as a background so the
    // segment's size holds.
    backgroundImage: {
      default: null,
      [forcedColors.active]: "none",
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: `linear-gradient(${color.accent}, ${color.accent})`,
    },
    backgroundRepeat: "no-repeat",
    backgroundSize: `100% ${borderWidth.thick}`,
    boxShadow: {
      default: elevation.raised,
      [stylex.when.ancestor(
        '[data-sk-tabs-indicator="underline"]',
        presentationMarker
      )]: "none",
    },
    color: {
      default: color.text,
      [forcedColors.active]: forcedColors.onHighlight,
    },
    forcedColorAdjust: { default: null, [forcedColors.active]: "none" },
  },
});
