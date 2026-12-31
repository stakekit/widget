import * as stylex from "@stylexjs/stylex";

/**
 * Forced colors, such as Windows high contrast: `active` is the query, and
 * the rest the user's own colors a part takes under it. The browser replaces
 * a part's colors with one fill and one text color and drops its shadow, so a
 * state those draw, such as a chosen tab, stops showing. Such a part sets
 * `forcedColorAdjust: "none"` under `active` and draws the state with
 * `highlight` and, for text over it, `onHighlight`.
 */
export const forcedColors = stylex.defineConsts({
  active: "@media (forced-colors: active)",
  canvas: "Canvas",
  highlight: "Highlight",
  muted: "GrayText",
  onHighlight: "HighlightText",
  text: "CanvasText",
} as const);
