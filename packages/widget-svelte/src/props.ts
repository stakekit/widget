import type {
  YieldWidgetConfiguration,
  YieldWidgetElement,
  YieldWidgetEventDetails,
  YieldWidgetEventNames,
} from "@stakekit/widget";
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Configuration = YieldWidgetConfiguration;

type OptionalField = {
  [Key in keyof Configuration]-?: Pick<Configuration, Key> extends Required<
    Pick<Configuration, Key>
  >
    ? never
    : Key;
}[keyof Configuration];

/**
 * The Host Configuration, one prop per `<yield-widget>` property. A prop left
 * out is never written; one that becomes `undefined` clears the property.
 */
export type YieldWidgetConfigurationProps = {
  [Key in Exclude<keyof Configuration, OptionalField>]: Configuration[Key];
} & {
  [Key in OptionalField]?: Configuration[Key] | undefined;
};

type WrapperEventName = YieldWidgetEventNames[keyof YieldWidgetEventNames];

/**
 * A wrapper event's callback prop: `on` and its `yieldWidgetEvents` name
 * (`chainState` is `onChainState`), as the React wrapper names it.
 */
export type YieldWidgetCallbackName<Name extends string> =
  `on${Capitalize<Name>}`;

/** One callback per `yield-*` event, called with the event's `detail`. */
export type YieldWidgetCallbackProps = {
  [Name in WrapperEventName as YieldWidgetCallbackName<Name>]?:
    | ((detail: YieldWidgetEventDetails[Name]) => void)
    | undefined;
};

/** The element's slots, as snippets. */
export type YieldWidgetSnippetProps = {
  /** A network picker in place of the widget's own (`chain-picker` slot). */
  chainPicker?: Snippet | undefined;
  /** Content under the widget (`footer` slot). */
  footer?: Snippet | undefined;
};

type OwnProp =
  | keyof Configuration
  | keyof YieldWidgetCallbackProps
  | keyof YieldWidgetSnippetProps
  | "element"
  | "children";

/** The other attributes of `<yield-widget>` (`class`, `style`, `id`, …). */
export type YieldWidgetHTMLAttributes = Omit<
  HTMLAttributes<YieldWidgetElement>,
  OwnProp
>;

export type YieldWidgetProps = YieldWidgetConfigurationProps &
  YieldWidgetCallbackProps &
  YieldWidgetSnippetProps &
  YieldWidgetHTMLAttributes & {
    /** The `<yield-widget>` element, for `bind:element`. */
    element?: YieldWidgetElement | undefined;
  };

export const callbackName = <Name extends string>(name: Name) =>
  `on${name.charAt(0).toUpperCase()}${name.slice(1)}` as YieldWidgetCallbackName<Name>;
