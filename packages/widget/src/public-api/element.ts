import type {
  SKTrackEvent,
  SKTrackPage,
  YieldWidgetConfiguration,
} from "./types.js";

/** A Host Configuration value the widget ignored, rejected or dropped. */
export type YieldWidgetConfigurationIssue = {
  /** The field, dotted for a nested value (`appearance.colors.light.accent`). */
  readonly path: string;
  readonly message: string;
};

/** The help content `openHelp` shows. */
export type YieldWidgetHelpType = "getInTouch" | "whatIsStakeKit";

/**
 * The events `<yield-widget>` dispatches, by name. Each is a `CustomEvent`
 * that bubbles and crosses shadow roots.
 */
export interface YieldWidgetEventMap {
  /** A tracked widget event, with today's display names. */
  "yield-track": CustomEvent<{
    readonly event: SKTrackEvent;
    readonly properties: Readonly<Record<string, unknown>>;
  }>;
  /** A tracked widget page. */
  "yield-page-view": CustomEvent<{
    readonly page: SKTrackPage;
    readonly properties: Readonly<Record<string, unknown>>;
  }>;
  /** The initial mount animation finished. */
  "yield-mount-animation-complete": CustomEvent<null>;
  /**
   * The chain the connected wallet is on and the chains it can switch to, for
   * a host picker in the `chain-picker` slot. Dispatched when either changes.
   */
  "yield-chain-state": CustomEvent<{
    readonly selectedChainId: number;
    readonly chainIds: ReadonlyArray<number>;
  }>;
  /**
   * The Host Configuration was rejected, or a change cannot apply. A rejected
   * initial configuration shows the widget-unavailable notice; a rejected
   * update keeps what applied before.
   */
  "yield-config-error": CustomEvent<{
    readonly issues: ReadonlyArray<YieldWidgetConfigurationIssue>;
  }>;
  /** A value was dropped or a change was ignored; the rest applies. */
  "yield-config-warning": CustomEvent<YieldWidgetConfigurationIssue>;
  /** The widget failed, or does not render (a second widget on the page). */
  "yield-error": CustomEvent<{ readonly message: string }>;
}

type Listener<K extends keyof YieldWidgetEventMap> = (
  this: YieldWidgetElement,
  event: YieldWidgetEventMap[K]
) => unknown;

/** The Host Configuration as element properties: each reads back what was set. */
type ConfigurationProperties = {
  -readonly [Key in keyof YieldWidgetConfiguration]-?:
    | YieldWidgetConfiguration[Key]
    | undefined;
};

/**
 * `<yield-widget>`: the widget as a custom element. Set the Host
 * Configuration as properties or attributes, listen to `yield-*` events, and
 * fill the `chain-picker` and `footer` slots. Style the frame through
 * `::part(frame)`.
 */
export interface YieldWidgetElement
  extends HTMLElement, ConfigurationProperties {
  /** Switches the connected wallet to `chainId`, one of `yield-chain-state`'s `chainIds`. */
  switchChain(chainId: number): void;
  /** Opens the widget's help dialog. */
  openHelp(type: YieldWidgetHelpType): void;
  addEventListener<K extends keyof YieldWidgetEventMap>(
    type: K,
    listener: Listener<K>,
    options?: boolean | AddEventListenerOptions
  ): void;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): void;
  removeEventListener<K extends keyof YieldWidgetEventMap>(
    type: K,
    listener: Listener<K>,
    options?: boolean | EventListenerOptions
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions
  ): void;
}

export interface YieldWidgetElementConstructor {
  new (): YieldWidgetElement;
  readonly prototype: YieldWidgetElement;
  /** The widget version that defined the element. */
  readonly version: string;
}

/**
 * Defines `<yield-widget>` unless the page already has: another copy of the
 * widget keeps its definition, with a console warning when its version
 * differs. Returns the definition in use.
 */
export type DefineYieldWidget = () => CustomElementConstructor;

/** A Host Configuration field: one `<yield-widget>` property each. */
export type YieldWidgetProperty = keyof YieldWidgetConfiguration;

/**
 * Each `yield-*` event's name in the framework wrappers: camelCase without the
 * `yield-` prefix (`yield-chain-state` is `chainState`, so `onChainState` in
 * React, `@chain-state` in Vue, `(chainState)` in Angular).
 */
export interface YieldWidgetEventNames {
  readonly "yield-track": "track";
  readonly "yield-page-view": "pageView";
  readonly "yield-mount-animation-complete": "mountAnimationComplete";
  readonly "yield-chain-state": "chainState";
  readonly "yield-config-error": "configError";
  readonly "yield-config-warning": "configWarning";
  readonly "yield-error": "error";
}

/** The `detail` of each wrapper event, by its wrapper name. */
export type YieldWidgetEventDetails = {
  readonly [
    Type in keyof YieldWidgetEventMap as YieldWidgetEventNames[Type]
  ]: YieldWidgetEventMap[Type]["detail"];
};

declare global {
  interface HTMLElementTagNameMap {
    "yield-widget": YieldWidgetElement;
  }
}
