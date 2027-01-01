import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";
import { ToggleGroup } from "effect/ui/kit";

import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { forcedColors } from "../tokens/forced-colors.stylex.ts";
import { motion } from "../tokens/motion.stylex.ts";
import { opacity } from "../tokens/opacity.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";
import { focusRingStyles } from "./focus-ring.ts";
import { hitAreaStyles } from "./hit-area.ts";
import type { ToggleOption } from "./segmented-control.ts";

/** One chip: a choice, and how many items it matches, formatted. */
type ChipOption<T extends string> = ToggleOption<T> &
  Readonly<{ count?: string | undefined }>;

/**
 * Filters as chips, on kit `ToggleGroup`: any number of them can be on, such
 * as the Activity filters. Arrow keys move between chips and Enter or Space
 * toggles one; an on chip is pressed. A chip's `count` follows its label in
 * tabular figures. Under a coarse pointer a chip's hit area grows to a
 * finger's without changing how it looks.
 */
export const ChipGroup = <M, const T extends string>(
  h: Html.H<M>,
  {
    key = "chip-group",
    options,
    value,
    onChange,
    label,
    disabled = false,
  }: Readonly<{
    /** Tells sibling groups apart under one parent. */
    key?: string;
    options: ReadonlyArray<ChipOption<T>>;
    /** The chosen chips; empty chooses none. */
    value: ReadonlyArray<NoInfer<T>>;
    onChange: (value: ReadonlyArray<T>) => M;
    /** Names the group. */
    label: string;
    disabled?: boolean;
  }>
) =>
  ToggleGroup(h, {
    key,
    props: {
      value,
      items: options.map((option) => ({
        value: option.value,
        disabled: option.disabled,
      })),
      multiple: true,
      disabled,
    },
    // The group's values are the options' own, so map them back to them.
    onEmit: ({ value: next }) =>
      onChange(
        next.flatMap((chosen) =>
          options
            .filter((option) => option.value === chosen)
            .map((option) => option.value)
        )
      ),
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
                sx([styles.chip, hitAreaStyles.coarse, focusRingStyles.visible])
              )
              .children(
                option.label,
                option.count !== undefined &&
                  h.span.pipe(sx(styles.count)).children(option.count)
              )
          )
        ),
  });

const styles = stylex.create({
  group: {
    gap: space[8],
    display: "flex",
    flexWrap: "wrap",
  },
  chip: {
    margin: 0,
    borderColor: {
      default: color.borderStrong,
      ":is([data-pressed])": color.accent,
      [forcedColors.active]: {
        default: forcedColors.text,
        ":is([data-pressed])": forcedColors.highlight,
      },
    },
    borderRadius: radius.pillControl,
    borderStyle: "solid",
    borderWidth: borderWidth.thin,
    gap: space[6],
    paddingBlock: space[4],
    paddingInline: space[12],
    alignItems: "center",
    backgroundColor: {
      default: color.surface,
      ":hover:not([data-disabled], [data-pressed])": color.surfaceHover,
      ":is([data-pressed])": color.accentSoft,
      [forcedColors.active]: {
        default: forcedColors.canvas,
        ":is([data-pressed])": forcedColors.highlight,
      },
    },
    color: {
      default: color.text,
      ":is([data-pressed])": color.accentText,
      [forcedColors.active]: {
        default: forcedColors.text,
        ":is([data-pressed])": forcedColors.onHighlight,
      },
    },
    cursor: { default: "pointer", ":is([data-disabled])": "not-allowed" },
    display: "inline-flex",
    fontFamily: font.sans,
    fontSize: fontSize.label,
    fontWeight: fontWeight.medium,
    forcedColorAdjust: {
      default: null,
      [forcedColors.active]: {
        default: "auto",
        ":is([data-pressed])": "none",
      },
    },
    lineHeight: lineHeight.label,
    opacity: { default: 1, ":is([data-disabled])": opacity.disabled },
    transform: {
      default: "none",
      ":active:not([data-disabled])": motion.press,
    },
    transitionDuration: motion.fast,
    transitionProperty:
      "background-color, border-color, color, opacity, transform",
    transitionTimingFunction: motion.easing,
    whiteSpace: "nowrap",
  },
  count: { fontVariantNumeric: "tabular-nums" },
});
