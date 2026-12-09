import * as stylex from "@stylexjs/stylex";

const systemSans =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/**
 * The system stacks; no webfont is loaded, and an Appearance Preset sets its
 * own system stack. `figure` sets amounts, rates and balances (the `display`
 * and `metric` roles, and tabular text): the sans stack unless a preset sets
 * figures apart, such as Porto's monospace numerals. A host's `sans`
 * replaces `figure` too, so the host's font wins over a preset's.
 */
export const font = stylex.defineVars({
  sans: systemSans,
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
  figure: systemSans,
});

/** A host may lighten or strengthen the scale. */
export const fontWeight = stylex.defineVars({
  regular: "400",
  medium: "500",
  semibold: "600",
});

/**
 * Type role sizes, in px so the host page's root font size does not scale
 * them. Each role pairs with the line height of the same key.
 */
export const fontSize = stylex.defineConsts({
  display: "32px",
  title: "20px",
  heading: "16px",
  metric: "18px",
  body: "14px",
  label: "13px",
  caption: "12px",
  overline: "11px",
});

export const lineHeight = stylex.defineConsts({
  display: "40px",
  title: "28px",
  heading: "24px",
  metric: "24px",
  body: "20px",
  label: "18px",
  caption: "16px",
  overline: "16px",
});
