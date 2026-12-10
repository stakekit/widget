/**
 * The `<yield-widget>` JSX props the `/jsx` entries put in each framework's
 * `IntrinsicElements`, framework-free.
 */
import type { YieldWidgetEventMap } from "./element.js";
import type { YieldWidgetConfiguration } from "./types.js";

/** The Host Configuration as props: one per element property. */
export type YieldWidgetJsxProperties = YieldWidgetConfiguration;

/**
 * Each `yield-*` event as an `on<event-name>` prop (`onyield-chain-state`),
 * the name React 19 and Preact attach a custom element's listeners from.
 */
export type YieldWidgetJsxEvents = {
  readonly [Type in keyof YieldWidgetEventMap as `on${Type}`]?: (
    event: YieldWidgetEventMap[Type]
  ) => void;
};

/** Each `yield-*` event as Solid's `on:<event-name>` prop. */
export type YieldWidgetSolidEvents = {
  readonly [Type in keyof YieldWidgetEventMap as `on:${Type}`]?: (
    event: YieldWidgetEventMap[Type]
  ) => void;
};
