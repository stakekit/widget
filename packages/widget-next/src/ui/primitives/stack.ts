import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { sx } from "../sx.ts";
import {
  type Align,
  alignStyles,
  type Direction,
  directionStyles,
  flexItemStyles,
  gapStyles,
  type Justify,
  justifyStyles,
  type LayoutElement,
  type Space,
} from "./layout.ts";

export type StackOptions = Readonly<{
  as?: LayoutElement;
  direction?: Direction;
  /** Space between children; the only space a Stack adds. */
  gap?: Space;
  /** Cross-axis alignment. */
  align?: Align;
  /** Main-axis distribution. */
  justify?: Justify;
  wrap?: boolean;
  /** Takes the remaining space in a parent row or column. */
  grow?: boolean;
}>;

/**
 * Lays out its children in a row or a column. Returns the element's
 * builder: the caller adds its children and attributes.
 */
export const Stack = <M>(
  h: Html.H<M>,
  {
    as = "div",
    direction = "column",
    gap = 0,
    align = "stretch",
    justify = "start",
    wrap = false,
    grow = false,
  }: StackOptions = {}
) =>
  h
    .el(as)
    .pipe(
      sx([
        styles.root,
        directionStyles[direction],
        gapStyles[gap],
        alignStyles[align],
        justifyStyles[justify],
        wrap && styles.wrap,
        grow && flexItemStyles.grow,
      ])
    );

const styles = stylex.create({
  root: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    boxSizing: "border-box",
    display: "flex",
    minWidth: 0,
  },
  wrap: { flexWrap: "wrap" },
});
