import type { CompiledStyles, StyleXArray } from "@stylexjs/stylex";
import * as stylex from "@stylexjs/stylex";

import {
  type ColorRoles,
  color,
  lightColorRoles,
} from "../tokens/color.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";

/** The color schemes the theme root applies. Light is the tokens' default. */
export type ColorScheme = "light" | "dark";

// The neutrals lean slightly toward the accent's blue, as in light.
// `surface` stands 1.16:1 off the canvas, so a filled card's edge reads, and
// `surfaceHover` 1.13:1 off `surface`, so hover reads as a change.
// `surfaceRaised` sits just above `surface`: in dark a shadow does not show,
// so the `raised` elevation outlines it instead (see `darkElevation`).
const darkColorRoles: ColorRoles = {
  background: "#0F1014",
  surface: "#1E1F27",
  surfaceHover: "#272932",
  surfaceRaised: "#23242D",
  border: "#2D2F39",
  borderStrong: "#3C3F4B",
  text: "#F3F4F7",
  textMuted: "#A1A3B3",
  textSubtle: "#6E7182",
  // 3.10:1 on `surfaceHover`, so a selected control's accent cue reads; the
  // greys above are as light as that allows. Hover deepens it (1.25:1 off the
  // accent) under the white text, which a lighter hover would drop below
  // 4.5:1.
  accent: "#4C62FF",
  accentHover: "#3B50F0",
  onAccent: "#FFFFFF",
  accentSoft: "#1E2238",
  accentText: "#9AA6FF",
  success: "#4ADE80",
  successSoft: "#16291E",
  warning: "#FBBF24",
  warningSoft: "#2E2614",
  danger: "#F87171",
  dangerSoft: "#2E1B1D",
  info: "#7DD3FC",
  infoSoft: "#0F2A3A",
  focusRing: "#8C9BFF",
  scrim: "rgb(0 0 0 / 0.64)",
};

const darkColors = stylex.createTheme(color, darkColorRoles);

// In dark, a shadow does not show on the canvas: the shell is outlined in
// the border role instead, a raised surface (a selected tab or segment, the
// picker trigger) adds a `borderStrong` outline to its shadow, so it reads
// against the surface it sits on, and an overlay, such as a dialog over the
// scrim, is edged in `border` over its shadow.
const darkElevation = stylex.createTheme(elevation, {
  raised: `0 0 0 1px ${color.borderStrong}, 0 1px 2px rgb(0 0 0 / 0.4), 0 2px 6px rgb(0 0 0 / 0.32)`,
  overlay: `0 0 0 1px ${color.border}, 0 12px 32px rgb(0 0 0 / 0.48)`,
  shell: `0 0 0 1px ${color.border}`,
});

const schemeStyles = stylex.create({
  light: { colorScheme: "light" },
  dark: { colorScheme: "dark" },
});

/** Everything the theme root applies for a color scheme. */
export const colorSchemeThemes = {
  light: [schemeStyles.light],
  dark: [darkColors, darkElevation, schemeStyles.dark],
};

/** Every Color Role's value in each color scheme, before any preset. */
export const colorSchemeRoles: Readonly<Record<ColorScheme, ColorRoles>> = {
  light: lightColorRoles,
  dark: darkColorRoles,
};

/**
 * An Appearance Preset's palette in one color scheme: its Color Role values
 * and the StyleX theme that applies them, built from the same `const`, so the
 * values the contrast test reads are the ones the theme root applies.
 */
export type PresetPalette = Readonly<{
  colors: Partial<ColorRoles>;
  theme: StyleXArray<CompiledStyles | null>;
}>;

// Preset palettes live beside the schemes' roles because a theme replaces
// any other theme over the same variables on an element: a dark palette's
// theme replaces the dark scheme's, so it is built over every dark role, and
// StyleX reads only values declared in this module. Light palettes override
// the defaults the variables declare, so they list only what they change.

// Utila: light only, on Utila's own palette exactly as it ships on `main`:
// the default accent on its `#F5F5F6` grey and `#E4E4E7` lines, `#C9CFFF`
// around inputs, `#373737` text, `#999999` secondary text and `#5C70FF` on
// its light accent chips, with informational text in the accent's text
// color. Its secondary text and accent chips read below WCAG AA; the
// contrast test exempts Utila by the product's choice. It also sets the roles
// the light defaults have since moved away from (`textSubtle`, `info`), so it
// still ships as on `main`.
const utilaColors = {
  background: "#FFFFFF",
  surface: "#F5F5F6",
  surfaceHover: "#EDEDEF",
  border: "#E4E4E7",
  borderStrong: "#C9CFFF",
  text: "#373737",
  textMuted: "#999999",
  textSubtle: "#8E8E99",
  accentSoft: "#F4F5FF",
  accentText: "#5C70FF",
  info: "#3448E6",
  infoSoft: "#F4F5FF",
  warningSoft: "#FFE9BD",
};

const utilaTheme = stylex.createTheme(color, utilaColors);

export const utilaPalette: PresetPalette = {
  colors: utilaColors,
  theme: utilaTheme,
};
