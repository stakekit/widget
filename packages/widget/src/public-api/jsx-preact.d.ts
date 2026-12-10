/**
 * `@stakekit/widget/jsx/preact`: types `<yield-widget>` in Preact JSX, which
 * sets a defined custom element's props as properties and attaches
 * `on<event>` props as listeners. Import it once, for its types:
 * `import type {} from "@stakekit/widget/jsx/preact"`.
 */
import type { YieldWidgetElement } from "./element.js";
import type {
  YieldWidgetJsxEvents,
  YieldWidgetJsxProperties,
} from "./jsx-props.js";

export type {
  YieldWidgetJsxEvents,
  YieldWidgetJsxProperties,
} from "./jsx-props.js";

declare module "preact" {
  namespace JSX {
    interface IntrinsicElements {
      "yield-widget": preact.HTMLAttributes<YieldWidgetElement> &
        YieldWidgetJsxProperties &
        YieldWidgetJsxEvents;
    }
  }
}
