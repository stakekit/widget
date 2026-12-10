/**
 * `@stakekit/widget/jsx`: types `<yield-widget>` in React 19 JSX, which sets
 * a defined custom element's props as properties and attaches `on<event>`
 * props as listeners. Import it once, for its types:
 * `import type {} from "@stakekit/widget/jsx"`. Preact and Solid have
 * `/jsx/preact` and `/jsx/solid`.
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

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "yield-widget": DetailedHTMLProps<
        HTMLAttributes<YieldWidgetElement>,
        YieldWidgetElement
      > &
        YieldWidgetJsxProperties &
        YieldWidgetJsxEvents;
    }
  }
}
