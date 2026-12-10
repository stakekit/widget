import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { sx } from "../sx.ts";
import {
  containerWidth,
  controlHeight,
  pickerTriggerHeight,
} from "../tokens/size.stylex.ts";
import {
  flexItemStyles,
  type LayoutElement,
  paddingBlockStyles,
  paddingInlineStyles,
  type Space,
} from "./layout.ts";
import { scrollStyles } from "./scroll.ts";

export type BoxOptions = Readonly<{
  as?: LayoutElement;
  padding?: Space;
  /** Wins over `padding` on the block axis. */
  paddingBlock?: Space;
  /** Wins over `padding` on the inline axis. */
  paddingInline?: Space;
  /** `full` fills the parent; `fit` shrinks to the content. */
  width?: keyof typeof widthStyles;
  /** Caps the width at a container size. */
  maxWidth?: keyof typeof maxWidthStyles;
  /**
   * Holds at least a control height, or a pill `Tabs` list's (`tabs`), such
   * as a row kept for controls that are not shown yet, so what follows does
   * not move when they appear.
   */
  minHeight?: keyof typeof minHeightStyles;
  /** Takes the remaining space in a row or column. */
  grow?: boolean;
  position?: keyof typeof positionStyles;
  overflow?: keyof typeof overflowStyles;
}>;

/**
 * A block with padding, a named width, position and overflow. Returns the
 * element's builder: the caller adds its children and attributes.
 */
export const Box = <M>(
  h: Html.H<M>,
  {
    as = "div",
    padding = 0,
    paddingBlock = padding,
    paddingInline = padding,
    width,
    maxWidth,
    minHeight,
    grow = false,
    position,
    overflow,
  }: BoxOptions = {}
) =>
  h
    .el(as)
    .pipe(
      sx([
        styles.root,
        paddingBlockStyles[paddingBlock],
        paddingInlineStyles[paddingInline],
        width && widthStyles[width],
        maxWidth && maxWidthStyles[maxWidth],
        minHeight && minHeightStyles[minHeight],
        grow && flexItemStyles.grow,
        position && positionStyles[position],
        overflow && overflowStyles[overflow],
        overflow === "auto" && scrollStyles.stableGutter,
      ])
    );

const styles = stylex.create({
  root: { margin: 0, listStyle: "none", boxSizing: "border-box", minWidth: 0 },
});

const widthStyles = stylex.create({
  full: { width: "100%" },
  fit: { width: "fit-content" },
});

const maxWidthStyles = stylex.create({
  sm: { maxWidth: containerWidth.sm },
  md: { maxWidth: containerWidth.md },
  split: { maxWidth: containerWidth.split },
});

const minHeightStyles = stylex.create({
  controlSm: { minHeight: controlHeight.sm },
  controlMd: { minHeight: controlHeight.md },
  controlLg: { minHeight: controlHeight.lg },
  tabs: { minHeight: pickerTriggerHeight.tabs },
});

const positionStyles = stylex.create({
  relative: { position: "relative" },
  sticky: { insetBlockStart: 0, position: "sticky" },
});

const overflowStyles = stylex.create({
  hidden: { overflow: "hidden" },
  auto: { overflow: "auto" },
});
