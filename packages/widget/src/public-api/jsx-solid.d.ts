/**
 * `@stakekit/widget/jsx/solid`: types `<yield-widget>` in Solid JSX, which
 * sets a custom element's props as properties and attaches `on:<event>`
 * props as listeners. Import it once, for its types:
 * `import type {} from "@stakekit/widget/jsx/solid"`.
 */
import type { YieldWidgetElement } from "./element.js";
import type {
  YieldWidgetJsxProperties,
  YieldWidgetSolidEvents,
} from "./jsx-props.js";

export type {
  YieldWidgetJsxProperties,
  YieldWidgetSolidEvents,
} from "./jsx-props.js";

// `solid-js` re-exports this namespace; the augmentation merges into its source.
declare module "solid-js/jsx-runtime" {
  namespace JSX {
    interface IntrinsicElements {
      "yield-widget": HTMLAttributes<YieldWidgetElement> &
        YieldWidgetJsxProperties &
        YieldWidgetSolidEvents;
    }
  }
}
