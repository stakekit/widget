import * as stylex from "@stylexjs/stylex";

/** Control heights; a host may change them. */
export const controlHeight = stylex.defineVars({
  sm: "32px",
  md: "40px",
  lg: "48px",
});

/** Icon sizes; `xl` is for an icon that illustrates, as in a `Spot`. */
export const iconSize = stylex.defineConsts({
  sm: "16px",
  md: "20px",
  lg: "24px",
  xl: "32px",
});

/**
 * A picker trigger's height: `md` a touch-sized pill around a `control`
 * avatar; `sm` a wallet header's pill around an `sm` avatar, as tall as a
 * small control. `tabs` is a role, not a step: as tall as a `Tabs` list, on
 * the 4px grid, so the tabs and the pills beside them share one row height.
 */
export const pickerTriggerHeight = stylex.defineConsts({
  sm: "32px",
  tabs: "40px",
  md: "44px",
});

/** Named widths, one per container size. */
export const containerWidth = stylex.defineConsts({
  sm: "400px",
  md: "520px",
  split: "960px",
});

/**
 * Grid tracks: the narrowest metric before metrics wrap, and the aside of the
 * split view.
 */
export const gridTrack = stylex.defineConsts({
  metricMin: "120px",
  splitAside: "380px",
});

/** The one-pixel box that keeps visually hidden content readable. */
export const visuallyHiddenBox = stylex.defineConsts({
  size: "1px",
  margin: "-1px",
});

/**
 * A `Spot`'s disc: `md` heads a message in a page section, `lg` a dialog or a
 * notice that fills the Widget, inside a `halo` ring.
 */
export const spotSize = stylex.defineConsts({
  md: "48px",
  lg: "64px",
  halo: "96px",
});
