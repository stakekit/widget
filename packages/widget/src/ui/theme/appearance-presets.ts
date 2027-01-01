import type { CompiledStyles, StyleXArray } from "@stylexjs/stylex";
import * as stylex from "@stylexjs/stylex";

import { type ColorRoles, color } from "../tokens/color.stylex.ts";
import { elevation } from "../tokens/elevation.stylex.ts";
import { pickerTrigger } from "../tokens/picker-trigger.stylex.ts";
import { controlRadius, radius } from "../tokens/radius.stylex.ts";
import { controlHeight } from "../tokens/size.stylex.ts";
import {
  figureWeight,
  fontWeight,
  roleWeight,
} from "../tokens/typography.stylex.ts";
import { applyHostColors } from "./appearance.ts";
import {
  type ColorScheme,
  colorSchemeRoles,
  type PresetPalette,
  utilaPalette,
} from "./color-schemes.ts";

/**
 * The Appearance Presets a Host Profile can name. `default` sets no values:
 * it is the base color scheme.
 */
export const appearancePresets = ["default", "utila"] as const;

export type AppearancePreset = (typeof appearancePresets)[number];

type PresetTheme = StyleXArray<CompiledStyles | null>;

/**
 * A preset's values: its themes over the radius, weight, control height and
 * elevation variables, and, for one with its own palette (in
 * `color-schemes.ts`), the color scheme it fixes whatever the host requests.
 */
type PresetDefinition = Readonly<{
  theme: PresetTheme;
  fixed?: Readonly<{ colorScheme: ColorScheme; palette: PresetPalette }>;
}>;

// Utila's identity beyond its colors is crisp and compact: small radii, pill
// controls cornered as its controls, shorter controls, and raised parts
// edged in its border over a faint shadow.

// Utila's corners and main button, as on `main`: 12px cards, a 14px frame,
// and a 40px call to action.
const utilaRadius = stylex.createTheme(radius, {
  badge: "4px",
  control: "8px",
  controlInner: "6px",
  card: "12px",
  overlay: "8px",
  shell: "14px",
  pillControl: "8px",
});

const utilaControlHeight = stylex.createTheme(controlHeight, {
  sm: "28px",
  md: "36px",
  lg: "40px",
});

const utilaElevation = stylex.createTheme(elevation, {
  raised: `0 0 0 1px ${color.border}, 0 1px 2px rgb(9 9 11 / 0.05)`,
  overlay: `0 0 0 1px ${color.border}, 0 12px 32px rgb(9 9 11 / 0.12)`,
  shell: `0 0 0 1px ${color.border}, 0 4px 16px rgb(9 9 11 / 0.05)`,
});

// The picker trigger's look, set on the theme root with the preset's other
// themes: a variable referencing another resolves where it is declared, so
// the raised look picks up the scheme's and preset's fill and elevation only
// when declared beside them. Utila's trigger sits flat in its outlined cards,
// whose edge is the only one: it takes its card's fill, tints on hover, and
// rounds more than Utila's other controls.
const raisedPickerTrigger = stylex.createTheme(pickerTrigger, {
  fill: color.surfaceRaised,
  shadow: elevation.raised,
  radius: radius.pillControl,
});

const utilaPickerTrigger = stylex.createTheme(pickerTrigger, {
  fill: "transparent",
  shadow: "none",
  radius: "12px",
});

// Regular-weight amounts and rates over semibold headings, as Utila's own UI.
const utilaFigureWeight = stylex.createTheme(figureWeight, { display: "400" });

// The heading role's weight, from the preset's or host's scale: set on the
// theme root beside it, as a variable referencing another resolves where it
// is declared. Headings sit a step under titles; Utila keeps them semibold,
// as it ships.
const mediumHeading = stylex.createTheme(roleWeight, {
  heading: fontWeight.medium,
});

const semiboldHeading = stylex.createTheme(roleWeight, {
  heading: fontWeight.semibold,
});

// A button's corners by its size, from the preset's or host's `control`
// radius: set on the theme root beside them, as a variable referencing
// another resolves where it is declared.
const sizedControlRadius = stylex.createTheme(controlRadius, {
  sm: `calc(${radius.control} * 2 / 3)`,
  md: `calc(${radius.control} * 5 / 6)`,
  lg: radius.control,
});

const presetDefinitions: Readonly<Record<AppearancePreset, PresetDefinition>> =
  {
    default: {
      theme: [raisedPickerTrigger, sizedControlRadius, mediumHeading],
    },
    utila: {
      fixed: { colorScheme: "light", palette: utilaPalette },
      theme: [
        utilaRadius,
        utilaControlHeight,
        utilaElevation,
        utilaPickerTrigger,
        utilaFigureWeight,
        sizedControlRadius,
        semiboldHeading,
      ],
    },
  };

/**
 * The color scheme a preset presents for the one a host requests: the
 * request, unless the preset fixes the scheme.
 */
export const presetColorScheme = (
  preset: AppearancePreset,
  requested: ColorScheme
): ColorScheme => presetDefinitions[preset].fixed?.colorScheme ?? requested;

/**
 * The themes the theme root applies for a preset, after those of the color
 * scheme the preset presents (see `presetColorScheme`).
 */
export const appearancePresetThemes = (
  preset: AppearancePreset
): PresetTheme => {
  const { fixed, theme } = presetDefinitions[preset];
  return [theme, fixed?.palette.theme ?? null];
};

/**
 * Every Color Role's value for a requested color scheme and Appearance
 * Preset, in the scheme the preset presents, with a host's colors and the
 * roles derived from them on top.
 */
export const resolveColorRoles = (
  requestedColorScheme: ColorScheme,
  preset: AppearancePreset,
  hostColors: Partial<ColorRoles> = {}
): ColorRoles => {
  const colorScheme = presetColorScheme(preset, requestedColorScheme);
  return applyHostColors(
    colorScheme,
    {
      ...colorSchemeRoles[colorScheme],
      ...presetDefinitions[preset].fixed?.palette.colors,
    },
    hostColors
  );
};
