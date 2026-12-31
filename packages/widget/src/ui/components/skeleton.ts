import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import type { TypeRole } from "../primitives/type-role.ts";
import { sx } from "../sx.ts";
import { color } from "../tokens/color.stylex.ts";
import { forcedColors } from "../tokens/forced-colors.stylex.ts";
import { keyframes } from "../tokens/keyframes.stylex.ts";
import { loadingVars, motion } from "../tokens/motion.stylex.ts";
import { callToAction } from "../tokens/presentation.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import {
  avatarSize,
  controlHeight,
  pickerTriggerHeight,
  skeletonHeight,
  skeletonPillWidth,
} from "../tokens/size.stylex.ts";
import { fontSize, lineHeight } from "../tokens/typography.stylex.ts";

const pulse = stylex.keyframes({
  "0%": { opacity: 0.8 },
  "50%": { opacity: 0.62 },
  "100%": { opacity: 0.8 },
});

type SkeletonWidth = keyof typeof widthStyles;

export type SkeletonOptions =
  | {
      /** A block, such as a control or a card, at a control height. */
      shape: "rect";
      height?: keyof typeof rectHeightStyles;
      width?: SkeletonWidth;
    }
  | {
      /**
       * A line of text in a type role, named as `Text` names it: it takes the
       * role's line height.
       */
      shape: "line";
      variant?: TypeRole;
      width?: SkeletonWidth;
    }
  | {
      /** An avatar at an avatar size. */
      shape: "circle";
      size?: keyof typeof circleStyles;
    }
  | {
      /**
       * A header pill, such as a wallet's network or account, that has yet
       * to show: as tall and as round as a `PickerTrigger` beside tabs, so the
       * row keeps its height and place, with a fixed width (`skeletonPillWidth`).
       */
      shape: "pill";
      width?: keyof typeof pillWidthStyles;
    };

/**
 * A placeholder for content that is loading. It is decorative: the region
 * that loads says it is busy.
 */
export const Skeleton = <M>(h: Html.H<M>, options: SkeletonOptions) =>
  h.span
    .attr("aria-hidden", "true")
    .pipe(
      sx([
        styles.root,
        options.shape === "rect" && [
          styles.rect,
          rectHeightStyles[options.height ?? "md"],
          widthStyles[options.width ?? "full"],
        ],
        options.shape === "line" && [
          styles.line,
          lineStyles[options.variant ?? "body"],
          widthStyles[options.width ?? "full"],
        ],
        options.shape === "circle" && [
          styles.circle,
          circleStyles[options.size ?? "md"],
        ],
        options.shape === "pill" && [
          styles.pill,
          pillWidthStyles[options.width ?? "md"],
        ],
      ])
    );

const styles = stylex.create({
  root: {
    animationDelay: loadingVars.skeletonDelay,
    animationFillMode: "backwards",
    animationName: keyframes.appear,
    boxSizing: "border-box",
    display: "block",
    flexShrink: 0,
    "::before": {
      borderRadius: "inherit",
      animationDelay: motion.pulseDelay,
      animationDuration: motion.pulse,
      animationIterationCount: "infinite",
      animationName: pulse,
      animationTimingFunction: motion.easing,
      backgroundColor: {
        default: color.border,
        [forcedColors.active]: forcedColors.muted,
      },
      content: '""',
      display: "block",
      forcedColorAdjust: {
        default: "auto",
        [forcedColors.active]: "none",
      },
      opacity: 0.8,
      height: "100%",
    },
  },
  rect: { borderRadius: radius.control },
  // The fill covers the role's glyph height, centered in its line height.
  line: { borderRadius: radius.badge },
  circle: { borderRadius: radius.pill },
  pill: { borderRadius: radius.pillControl, height: pickerTriggerHeight.tabs },
});

const pillWidthStyles = stylex.create({
  sm: { width: skeletonPillWidth.sm },
  md: { width: skeletonPillWidth.md },
});

const widthStyles = stylex.create({
  full: { width: "100%" },
  threeQuarters: { width: "75%" },
  half: { width: "50%" },
  quarter: { width: "25%" },
});

const rectHeightStyles = stylex.create({
  sm: { height: controlHeight.sm },
  md: { height: controlHeight.md },
  lg: { height: controlHeight.lg },
  // The parent's height, such as a chart's plot.
  fill: { height: "100%" },
  // A page's call-to-action, at the call-to-action height it stands in for.
  cta: { height: callToAction.height },
  // A block taller than a control, such as an amount panel or a section.
  panel: { height: skeletonHeight.panel },
  section: { height: skeletonHeight.section },
});

const lineStyles = stylex.create({
  display: {
    paddingBlock: `calc((${lineHeight.display} - ${fontSize.display}) / 2)`,
    height: lineHeight.display,
  },
  title: {
    paddingBlock: `calc((${lineHeight.title} - ${fontSize.title}) / 2)`,
    height: lineHeight.title,
  },
  heading: {
    paddingBlock: `calc((${lineHeight.heading} - ${fontSize.heading}) / 2)`,
    height: lineHeight.heading,
  },
  metric: {
    paddingBlock: `calc((${lineHeight.metric} - ${fontSize.metric}) / 2)`,
    height: lineHeight.metric,
  },
  body: {
    paddingBlock: `calc((${lineHeight.body} - ${fontSize.body}) / 2)`,
    height: lineHeight.body,
  },
  label: {
    paddingBlock: `calc((${lineHeight.label} - ${fontSize.label}) / 2)`,
    height: lineHeight.label,
  },
  caption: {
    paddingBlock: `calc((${lineHeight.caption} - ${fontSize.caption}) / 2)`,
    height: lineHeight.caption,
  },
  overline: {
    paddingBlock: `calc((${lineHeight.overline} - ${fontSize.overline}) / 2)`,
    height: lineHeight.overline,
  },
});

const circleStyles = stylex.create({
  xs: { height: avatarSize.xs, width: avatarSize.xs },
  sm: { height: avatarSize.sm, width: avatarSize.sm },
  md: { height: avatarSize.md, width: avatarSize.md },
  lg: { height: avatarSize.lg, width: avatarSize.lg },
  xl: { height: avatarSize.xl, width: avatarSize.xl },
});
