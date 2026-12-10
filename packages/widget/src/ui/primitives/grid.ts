import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { sx } from "../sx.ts";
import {
  type Align,
  alignStyles,
  columnsStyles,
  flexItemStyles,
  gapStyles,
  type LayoutElement,
  type ResponsiveColumns,
  type Space,
} from "./layout.ts";

export type GridOptions = Readonly<{
  as?: LayoutElement;
  /**
   * One to four equal columns, or a named template: `metrics` fits as many
   * metric columns as the width allows, `split` is the split view's aside and
   * main pane, `flanked` is a centre cell at its content's width between two
   * equal flanks, so the centre stays centred whatever the flanks hold; in a
   * row too narrow for that, the flanks keep their content's width and the
   * centre narrows.
   */
  columns?: ResponsiveColumns;
  gap?: Space;
  /** Cross-axis alignment of each cell. */
  align?: Align;
  /** Takes the remaining space in a parent row or column. */
  grow?: boolean;
}>;

/**
 * Lays out its children in columns. Returns the element's builder: the
 * caller adds its children and attributes.
 */
export const Grid = <M>(
  h: Html.H<M>,
  {
    as = "div",
    columns = 1,
    gap = 0,
    align = "stretch",
    grow = false,
  }: GridOptions = {}
) =>
  h
    .el(as)
    .pipe(
      sx([
        styles.root,
        columnsStyles(columns),
        gapStyles[gap],
        alignStyles[align],
        grow && flexItemStyles.grow,
      ])
    );

const styles = stylex.create({
  root: {
    margin: 0,
    padding: 0,
    listStyle: "none",
    boxSizing: "border-box",
    display: "grid",
    minWidth: 0,
  },
});
