"use client";

/**
 * `<YieldWidget>`: `<yield-widget>` as a React component, for React 18 and
 * 19. One implementation serves both: the component renders the element and,
 * in layout effects, sets each Host Configuration prop as an element property
 * and listens to each `yield-*` event. React 19 could pass both through JSX;
 * React 18 sets JSX props on a custom element as attributes and attaches no
 * custom event listeners.
 */
import {
  defineYieldWidget,
  type YieldWidgetConfiguration,
  type YieldWidgetElement,
  type YieldWidgetEventDetails,
  yieldWidgetEvents,
  yieldWidgetProperties,
} from "@stakekit/widget";
import {
  createElement,
  type CSSProperties,
  forwardRef,
  type ForwardRefExoticComponent,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
  type RefAttributes,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

// Defines <yield-widget> before the first render; on a server, where there
// are no custom elements, it does nothing.
defineYieldWidget();

type EventName = keyof YieldWidgetEventDetails;

/** Each `yield-*` event as a callback prop receiving its `detail`. */
export type YieldWidgetEventProps = {
  readonly [Name in EventName as `on${Capitalize<Name>}`]?:
    | ((detail: YieldWidgetEventDetails[Name]) => void)
    | undefined;
};

type RequiredField = {
  [Field in keyof YieldWidgetConfiguration]-?: object extends Pick<
    YieldWidgetConfiguration,
    Field
  >
    ? never
    : Field;
}[keyof YieldWidgetConfiguration];

/**
 * The Host Configuration as props, one element property each. Leaving a prop
 * out after setting it sets its property to `undefined`.
 */
export type YieldWidgetConfigurationProps = {
  readonly [Field in RequiredField]: YieldWidgetConfiguration[Field];
} & {
  readonly [Field in Exclude<keyof YieldWidgetConfiguration, RequiredField>]?:
    | YieldWidgetConfiguration[Field]
    | undefined;
};

/** The widget's slots, rendered into `<yield-widget>` when given. */
export type YieldWidgetSlotProps = {
  /**
   * The host's network picker, in place of the widget's own: it reads
   * `onChainState` and calls `switchChain` on the ref.
   */
  readonly chainPicker?: ReactNode;
  /** Shown below the widget's frame. */
  readonly footer?: ReactNode;
};

/** The element's own attributes (`className`, `style`, `id`, `aria-*`, …). */
export type YieldWidgetHostProps = Omit<
  HTMLAttributes<YieldWidgetElement>,
  | keyof YieldWidgetConfiguration
  | keyof YieldWidgetEventProps
  | keyof YieldWidgetSlotProps
  | "children"
  | "dangerouslySetInnerHTML"
>;

export type YieldWidgetProps = YieldWidgetConfigurationProps &
  YieldWidgetEventProps &
  YieldWidgetSlotProps &
  YieldWidgetHostProps;

const eventProps = Object.entries(yieldWidgetEvents).map(
  ([type, name]) =>
    [type, `on${name.charAt(0).toUpperCase()}${name.slice(1)}`] as const
);

const ownProps: ReadonlySet<string> = new Set([
  ...yieldWidgetProperties,
  ...eventProps.map(([, prop]) => prop),
  "chainPicker",
  "footer",
]);

const slotStyle: CSSProperties = { display: "contents" };

const useClientLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

const subscribeToNothing = () => () => {};

const assignRef = <A,>(ref: Ref<A> | undefined, value: A | null) => {
  if (typeof ref === "function") ref(value);
  else if (ref) Reflect.set(ref, "current", value);
};

/**
 * `<yield-widget>` with its Host Configuration as props, its events as
 * `on<Event>` callbacks and its slots as `chainPicker` and `footer`. The ref
 * is the element, for `switchChain` and `openHelp`. Importing this module
 * defines the element; on the server it renders nothing.
 */
export const YieldWidget: ForwardRefExoticComponent<
  YieldWidgetProps & RefAttributes<YieldWidgetElement>
> = forwardRef<YieldWidgetElement, YieldWidgetProps>(
  function YieldWidget(props, ref) {
    // False while rendering on the server and hydrating, true after. The
    // element renders on the client only: upgraded from server HTML before
    // React sets its properties, it would mount without them.
    const isClient = useSyncExternalStore(
      subscribeToNothing,
      () => true,
      () => false
    );
    const element = useRef<YieldWidgetElement | null>(null);
    const latestProps = useRef(props);
    const [applied] = useState(() => new Map<string, unknown>());

    const setElement = useCallback(
      (node: YieldWidgetElement | null) => {
        element.current = node;
        assignRef(ref, node);
      },
      [ref]
    );

    // Listeners first, so they hear what the first properties cause. Each
    // calls the callback of the latest render.
    useClientLayoutEffect(() => {
      const node = element.current;
      if (node === null) return undefined;
      const listeners = eventProps.map(([type, prop]) => {
        const listener = (event: Event) => {
          const callback: unknown = Reflect.get(latestProps.current, prop);
          if (typeof callback === "function") {
            callback(event instanceof CustomEvent ? event.detail : undefined);
          }
        };
        node.addEventListener(type, listener);
        return [type, listener] as const;
      });
      return () => {
        for (const [type, listener] of listeners) {
          node.removeEventListener(type, listener);
        }
      };
    }, [isClient]);

    // Sets each property whose prop changed; the element checks one task's
    // writes together.
    useClientLayoutEffect(() => {
      latestProps.current = props;
      const node = element.current;
      if (node === null) return;
      for (const field of yieldWidgetProperties) {
        const value = props[field];
        if (applied.get(field) !== value) {
          applied.set(field, value);
          Reflect.set(node, field, value);
        }
      }
    });

    if (!isClient) return null;

    const host: Record<string, unknown> = { ref: setElement };
    for (const [name, value] of Object.entries(props)) {
      // React 18 writes a custom element's `className` as a `className`
      // attribute; both versions write `class` as the attribute.
      if (name === "className") host["class"] = value;
      else if (!ownProps.has(name)) host[name] = value;
    }
    return createElement(
      "yield-widget",
      host,
      props.chainPicker === undefined ? null : (
        <div slot="chain-picker" style={slotStyle}>
          {props.chainPicker}
        </div>
      ),
      props.footer === undefined ? null : (
        <div slot="footer" style={slotStyle}>
          {props.footer}
        </div>
      )
    );
  }
);
