/**
 * The Design System's main interface, for Features and application
 * composition (spec §6): parts as view functions, and their finite option
 * types. Plain values in; Features format and translate.
 */
export { Logo } from "./artwork/logo.ts";
export { MorphoMark } from "./artwork/morpho-mark.ts";
export { Spot } from "./artwork/spot.ts";
export type { FixedIconName } from "./icons/glyphs.ts";
export { Box } from "./primitives/box.ts";
export { Grid } from "./primitives/grid.ts";
export { Icon } from "./primitives/icon.ts";
export { InlineIcon } from "./primitives/inline-icon.ts";
export { Stack } from "./primitives/stack.ts";
export { Text, TextMark, TextStrong } from "./primitives/text.ts";
export type { TypeRole } from "./primitives/type-role.ts";
export { VisuallyHidden } from "./primitives/visually-hidden.ts";
export {
  HostSlot,
  PageOutlet,
  WidgetFrame,
  WidgetNotice,
} from "./widget-frame.ts";
