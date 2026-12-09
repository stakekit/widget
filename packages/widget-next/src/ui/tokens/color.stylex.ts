import * as stylex from "@stylexjs/stylex";

/**
 * The light scheme's Color Role values, which are the tokens' defaults.
 * `theme/color-schemes.ts` holds the dark ones. They are plain data, so theme
 * resolution, and the contrast test through it, reads the values the theme
 * applies.
 *
 * The neutrals lean slightly toward the accent's blue, so greys and accent
 * read as one palette. `info` is a sky blue of its own, apart from the
 * accent, so an informational notice never reads as a selected control.
 */
const lightColorRoles = {
  background: "#FFFFFF",
  // `surface` stands 1.16:1 off the canvas, so a filled card's edge reads
  // without a border of its own. `surfaceHover` stands 1.13:1 off `surface`,
  // so hover reads as a change, while the accent keeps 3.65:1 and muted text
  // 4.99:1 on it.
  surface: "#EDEEF3",
  surfaceHover: "#DFE1E9",
  surfaceRaised: "#FFFFFF",
  border: "#DDDFE7",
  borderStrong: "#D0D3DE",
  text: "#16171D",
  textMuted: "#5A5D6E",
  textSubtle: "#8A8D9E",
  accent: "#4A60FF",
  accentHover: "#3B50F0",
  onAccent: "#FFFFFF",
  accentSoft: "#EEF0FF",
  accentText: "#3448E6",
  success: "#116932",
  successSoft: "#E7F6EC",
  warning: "#93400A",
  warningSoft: "#FEF3E2",
  danger: "#B42318",
  dangerSoft: "#FDECEC",
  info: "#0369A1",
  infoSoft: "#E0F2FE",
  focusRing: "#4A60FF",
  scrim: "rgb(9 9 11 / 0.48)",
};

/**
 * The Color Roles every Design System part reads. StyleX names each custom
 * property `--sk` followed directly by a hash, a namespace apart from the
 * legacy `--sk-*` theme variables. The names are not a host contract.
 */
export const color = stylex.defineVars(lightColorRoles);
