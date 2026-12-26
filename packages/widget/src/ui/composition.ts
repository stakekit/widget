/**
 * The Design System's composition interface, for application composition
 * only (spec §6): the theme root and theme resolution for a color scheme,
 * Appearance Preset, Presentation Settings and host Appearance; the
 * operating system's display preferences; the overlay stack; and the key
 * the wallet services' open SDK modal is shared under, which steps every
 * open `Modal` aside.
 */
export {
  appearancePresets,
  presetColorScheme,
  resolveColorRoles,
} from "./theme/appearance-presets.ts";
export type { ColorScheme } from "./theme/color-schemes.ts";
export {
  makeOverlayStack,
  OverlayStack,
  overlayEntry,
} from "./overlays/overlay-stack.ts";
export { WalletModalKey } from "./components/modal.ts";
export { DisplayPreferences } from "./theme/display-preferences.ts";
export {
  type PresentationSettings,
  ThemeRoot,
  type ThemeSettings,
} from "./theme/theme-root.ts";
export type { ColorRole } from "./tokens/color.stylex.ts";
