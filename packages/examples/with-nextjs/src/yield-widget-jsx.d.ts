// Types `<yield-widget>` in React 19 JSX: its Host Configuration as
// properties and its events as `on<event>` props. The widget ships no React
// types; copy this file into your app.
import type {
  YieldWidgetConfiguration,
  YieldWidgetElement,
  YieldWidgetEventMap,
} from "@stakekit/widget";
import type { DetailedHTMLProps, HTMLAttributes } from "react";

type YieldWidgetEventProps = {
  [Type in keyof YieldWidgetEventMap as `on${Type}`]?: (
    event: YieldWidgetEventMap[Type]
  ) => void;
};

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "yield-widget": DetailedHTMLProps<
        HTMLAttributes<YieldWidgetElement>,
        YieldWidgetElement
      > &
        YieldWidgetConfiguration &
        YieldWidgetEventProps;
    }
  }
}
