/**
 * Types the raw `<yield-widget>` element in Svelte templates: its Host
 * Configuration as properties and its events as `onyield-*` attributes. For
 * hosts that use the element instead of `<YieldWidget>`; add
 * `/// <reference types="@stakekit/widget-svelte/elements" />` to a `.d.ts`
 * file of your app (such as `src/app.d.ts`).
 */
import type {
  YieldWidgetConfiguration,
  YieldWidgetElement,
  YieldWidgetEventMap,
} from "@stakekit/widget";
import type { HTMLAttributes } from "svelte/elements";

type YieldWidgetEventAttributes = {
  [Type in keyof YieldWidgetEventMap as `on${Type}`]?:
    | ((
        event: YieldWidgetEventMap[Type] & { currentTarget: YieldWidgetElement }
      ) => void)
    | undefined
    | null;
};

type YieldWidgetPropertyAttributes = {
  [Key in keyof YieldWidgetConfiguration]?:
    | YieldWidgetConfiguration[Key]
    | undefined;
};

declare global {
  namespace svelteHTML {
    interface IntrinsicElements {
      "yield-widget": HTMLAttributes<YieldWidgetElement> &
        YieldWidgetPropertyAttributes &
        YieldWidgetEventAttributes;
    }
  }
}
