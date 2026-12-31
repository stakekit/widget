/**
 * `@stakekit/widget/react`: types `<yield-widget>` in React 19 JSX, opted
 * into with `import type {} from "@stakekit/widget/react"`. Types only: the
 * package ships no React code and its other entries never load this file, so
 * hosts without React need no React types.
 *
 * React 19 sets a prop the defined element has as a property and adds a
 * listener for an `on<event>` function prop. Pass the Host Configuration
 * either whole as `config` or as one prop per field, never both; memoize a
 * `config` object, since each new object is a new configuration.
 *
 * Render the element on the client only (in Next.js, `next/dynamic` with
 * `ssr: false`): React sets no properties on a custom element while hydrating
 * server-rendered HTML, so the widget would receive no configuration. Where
 * the server must render it, also assign `config` through a ref in an effect,
 * then import `@stakekit/widget/define` there.
 */
import type {
  YieldWidgetElement,
  YieldWidgetEventMap,
} from "./public-api/element.js";
import type { YieldWidgetConfiguration } from "./public-api/types.js";

type ConfigurationField = keyof YieldWidgetConfiguration;

/** The Host Configuration as one prop per field, or whole as `config`. */
type ConfigurationProps =
  | (YieldWidgetConfiguration & { config?: never })
  | ({ config: YieldWidgetConfiguration } & {
      [Field in ConfigurationField]?: never;
    });

/** `onyield-track` and the other `yield-*` events, as React 19 binds them. */
type EventProps = {
  [Type in keyof YieldWidgetEventMap as `on${Type}`]?: (
    event: YieldWidgetEventMap[Type]
  ) => void;
};

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "yield-widget": Omit<
        DetailedHTMLProps<
          HTMLAttributes<YieldWidgetElement>,
          YieldWidgetElement
        >,
        ConfigurationField | "config"
      > &
        EventProps &
        ConfigurationProps;
    }
  }
}
