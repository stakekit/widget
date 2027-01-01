import type {
  ConfigurationIssue,
  HostEventDetails,
} from "../domain/host-events/contract.js";
import type { YieldWidgetConfiguration, YieldWidgetUpdate } from "./types.js";

/** A Host Configuration value the widget ignored, rejected or dropped. */
export type YieldWidgetConfigurationIssue = ConfigurationIssue;

/** The help content `openHelp` shows. */
export type YieldWidgetHelpType = "getInTouch" | "whatIsStakeKit";

/**
 * The events `<yield-widget>` dispatches, by name, each a `CustomEvent` with
 * the `detail` the widget dispatches it with. Each bubbles and crosses shadow
 * roots; only `yield-done` is cancelable. Narrow `yield-track` on
 * `detail.event`, and `yield-page-view` on `detail.page`, to read their
 * `properties`.
 */
export type YieldWidgetEventMap = {
  -readonly [Type in keyof HostEventDetails]: CustomEvent<
    HostEventDetails[Type]
  >;
};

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
 * Configuration through `config`, properties or attributes and listen to `yield-*` events.
 *
 * @slot chain-picker - Replaces the network picker for Zerion while the connected wallet can switch chains. Read `yield-chain-state`; call `switchChain`.
 * @slot footer - Host content below the widget's frame.
 * @csspart frame - The widget's rounded canvas, its only styling hook.
 */
export interface YieldWidgetElement
  extends HTMLElement, ConfigurationProperties {
  /**
   * A shallow snapshot of requested fields, including a rejected update, which
   * the next write that makes the whole valid applies.
   */
  get config(): Readonly<Partial<ConfigurationProperties>>;
  /** Replaces every field; set a complete configuration, including the API key. */
  set config(value: YieldWidgetConfiguration);
  /**
   * Patches only the supplied live fields, in the same batch as property
   * writes. A patch that is invalid by itself is reported and leaves nothing
   * behind; the batch's other writes apply.
   */
  update(patch: YieldWidgetUpdate): void;
  /** Switches the connected wallet to `chainId`, one of `yield-chain-state`'s `chainIds`. */
  switchChain(chainId: number): void;
  /** Opens the widget's help dialog, also over its maintenance and unavailable notices. */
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

declare global {
  interface HTMLElementTagNameMap {
    "yield-widget": YieldWidgetElement;
  }
}
