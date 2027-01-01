import "./reset.css";
import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import type { SkAttributeValue } from "../sk-attributes.ts";
import { color } from "../tokens/color.stylex.ts";
import {
  callToAction,
  gutter as gutterVars,
  presentationMarker,
} from "../tokens/presentation.stylex.ts";
import { controlHeight } from "../tokens/size.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import {
  font,
  fontSize,
  fontWeight,
  lineHeight,
} from "../tokens/typography.stylex.ts";
import {
  type AppearancePreset,
  appearancePresetThemes,
  presetColorScheme,
  resolveColorRoles,
} from "./appearance-presets.ts";
import { type Appearance, appearanceProperties } from "./appearance.ts";
import { type ColorScheme, colorSchemeThemes } from "./color-schemes.ts";

/** The call-to-action height: the `md` or `lg` control height. */
type CallToActionSize = "md" | "lg";

/** The gap between a page's sections and its edge: 16 (`md`) or 20 (`lg`). */
type GutterSize = "md" | "lg";

/**
 * How the selected tab is marked: a line under it, a raised pill in a track,
 * or a flat tint behind it with no track.
 */
export type TabsIndicator = SkAttributeValue<"data-sk-tabs-indicator">;

/**
 * How surfaces sit on the canvas: as fills, lifted off it with a shadow, or
 * as fills edged in the `border` role.
 */
export type SurfaceStyle = SkAttributeValue<"data-sk-surface-style">;

/** Every Presentation Setting the theme root applies. */
export type PresentationSettings = Readonly<{
  callToActionSize: CallToActionSize;
  gutter: GutterSize;
  surfaceStyle: SurfaceStyle;
  tabsIndicator: TabsIndicator;
}>;

/** Everything the theme root resolves its theme from. */
export type ThemeSettings = Readonly<{
  appearance: Appearance;
  appearancePreset: AppearancePreset;
  /** The scheme the host requests, `system` already resolved; a preset may fix another. */
  colorScheme: ColorScheme;
  presentation: PresentationSettings;
}>;

// One theme per setting's value, over that setting's own variables, so the
// settings compose. Each is declared on the theme root, so a preset's or
// host's `controlHeight` set there reaches the call to action: a variable
// default referencing another variable resolves once, at `:host`.
const mediumCallToAction = stylex.createTheme(callToAction, {
  height: controlHeight.md,
});

const largeCallToAction = stylex.createTheme(callToAction, {
  height: controlHeight.lg,
});

const mediumGutter = stylex.createTheme(gutterVars, { size: space[16] });

const largeGutter = stylex.createTheme(gutterVars, { size: space[20] });

const callToActionThemes = { md: mediumCallToAction, lg: largeCallToAction };

const gutterThemes = { md: mediumGutter, lg: largeGutter };

// A stacking context of its own, and the text defaults: host styles do not
// cross the shadow boundary, but inherited properties do, and stop here. The
// Widget's languages all read left to right.
const rootStyles = stylex.create({
  root: {
    color: color.text,
    direction: "ltr",
    fontFamily: font.sans,
    fontSize: fontSize.body,
    fontStyle: "normal",
    fontVariantCaps: "normal",
    fontWeight: fontWeight.regular,
    hyphens: "manual",
    isolation: "isolate",
    letterSpacing: "normal",
    lineHeight: lineHeight.body,
    overflowWrap: "normal",
    textAlign: "start",
    textIndent: 0,
    textShadow: "none",
    textTransform: "none",
    whiteSpace: "normal",
    wordBreak: "normal",
    wordSpacing: "normal",
  },
});

/**
 * What the theme root carries for a color scheme, Appearance Preset,
 * Presentation Settings and host Appearance: its classes, its inline custom
 * properties and the Presentation Setting attributes components read
 * through `presentationMarker`. A preset that fixes the color scheme
 * overrides the requested one. The host's Appearance is set over the scheme
 * and preset themes as inline custom properties, which `BrowserHost` writes
 * through the CSSOM: a host's Content Security Policy that allows no inline
 * styles would drop the same `style` set with `setAttribute`.
 */
export const themeRootAttributes = ({
  appearance,
  appearancePreset,
  colorScheme: requested,
  presentation,
}: ThemeSettings): Readonly<{
  class: string;
  style: string;
  "data-sk-surface-style": SurfaceStyle;
  "data-sk-tabs-indicator": TabsIndicator;
}> => {
  const colorScheme = presetColorScheme(appearancePreset, requested);
  const { className = "" } = stylex.props(
    colorSchemeThemes[colorScheme],
    appearancePresetThemes(appearancePreset, colorScheme),
    callToActionThemes[presentation.callToActionSize],
    gutterThemes[presentation.gutter],
    presentationMarker,
    rootStyles.root
  );
  const properties = appearanceProperties(
    colorScheme,
    resolveColorRoles(colorScheme, appearancePreset),
    appearance
  );
  return {
    class: className,
    style: Object.entries(properties)
      .map(([name, value]) => `${name}:${value}`)
      .join(";"),
    "data-sk-surface-style": presentation.surfaceStyle,
    "data-sk-tabs-indicator": presentation.tabsIndicator,
  };
};

/**
 * The theme root (spec §6): the element inside the shadow root that carries
 * the theme's classes, the Presentation Settings and the host's Appearance
 * variables, and `lang`. Kit popups open in the top layer from inside it,
 * so they carry the same theme. Returns the builder: the caller adds the
 * widget inside it.
 */
export const ThemeRoot = <M>(
  h: Html.H<M>,
  settings: ThemeSettings & Readonly<{ language: string | undefined }>
) => {
  const attributes = themeRootAttributes(settings);
  return h.div
    .attr("data-sk-root", "")
    .attr("data-sk-surface-style", attributes["data-sk-surface-style"])
    .attr("data-sk-tabs-indicator", attributes["data-sk-tabs-indicator"])
    .attr("lang", settings.language)
    .attr("class", attributes.class)
    .attr("style", attributes.style === "" ? undefined : attributes.style);
};
