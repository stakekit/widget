/**
 * `<YieldWidget>`: the `<yield-widget>` custom element as a Svelte 5
 * component. The first one to mount defines the element, once it has set its
 * properties.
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
