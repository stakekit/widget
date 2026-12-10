/**
 * `@stakekit/widget/jsx`: types `<yield-widget>` in React 19 JSX, which sets
 * a defined custom element's props as properties and attaches `on<event>`
 * props as listeners. Import it once, for its types:
 * `import type {} from "@stakekit/widget/jsx"`. Preact and Solid have
 * `/jsx/preact` and `/jsx/solid`. It compiles against @types/react 18.2.6 or
 * later (the first with `React.JSX`), its optional peer range, so React 18
 * hosts of `@stakekit/widget-react` install beside their @types/react 18.
 * React 18 itself sets these props as attributes: those hosts use the wrapper.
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
