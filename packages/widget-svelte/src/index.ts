/**
 * `<YieldWidget>`: the `<yield-widget>` custom element as a Svelte 5
 * component. Importing it defines the element in the browser.
 */
export { default as YieldWidget } from "./yield-widget.svelte";
export type {
  YieldWidgetCallbackName,
  YieldWidgetCallbackProps,
  YieldWidgetConfigurationProps,
  YieldWidgetHTMLAttributes,
  YieldWidgetProps,
  YieldWidgetSnippetProps,
} from "./props.js";
