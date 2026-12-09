import { Context, Effect, Layer } from "effect";

import type {
  trackEventMap,
  trackPageMap,
} from "#legacy/services/tracking/types.ts";

/** A Host Configuration value the widget ignored, rejected or dropped. */
export type ConfigurationIssue = Readonly<{
  /** The field, dotted for a nested value (`appearance.colors.light.accent`). */
  path: string;
  message: string;
}>;

/**
 * Declared in the old tracking map but never sent; this major removes them
 * from the public event names (spec §2).
 */
const neverSentTrackEvents = [
  "Import validator modal opened",
  "Transaction not confirmed",
  "Validator imported",
  "Yield selected",
  "system/initToken",
  "system/initYield",
] as const;

type NeverSentTrackEvent = (typeof neverSentTrackEvents)[number];

type TrackEvent = (typeof trackEventMap)[keyof typeof trackEventMap];

type SentTrackEvent = Exclude<TrackEvent, NeverSentTrackEvent>;

/** A tracking event `yield-track` carries; the never-sent ones are not. */
export const isSentTrackEvent = (event: TrackEvent): event is SentTrackEvent =>
  !neverSentTrackEvents.some((neverSent) => neverSent === event);

export type ChainState = Readonly<{
  selectedChainId: number;
  chainIds: ReadonlyArray<number>;
}>;

/**
 * Every notification the element dispatches to its host, by DOM event name,
 * with its `detail` (spec §2). `public-api/element.ts` publishes the same map
 * as `YieldWidgetEventMap`; the entry's type annotation checks they agree.
 */
export type HostEventDetails = {
  /** Today's tracking event display names and properties. */
  "yield-track": Readonly<{
    event: SentTrackEvent;
    properties: Readonly<Record<string, unknown>>;
  }>;
  "yield-page-view": Readonly<{
    page: (typeof trackPageMap)[keyof typeof trackPageMap];
    properties: Readonly<Record<string, unknown>>;
  }>;
  "yield-mount-animation-complete": null;
  "yield-chain-state": ChainState;
  /** A rejected Host Configuration, or a change the widget cannot apply. */
  "yield-config-error": Readonly<{
    issues: ReadonlyArray<ConfigurationIssue>;
  }>;
  /** A dropped value or an ignored change; the rest applies. */
  "yield-config-warning": ConfigurationIssue;
  /** The widget failed, or refused to render. */
  "yield-error": Readonly<{ message: string }>;
};

export type HostEventType = keyof HostEventDetails;

/**
 * Dispatches a host event on `target` (the element): a `CustomEvent` that
 * bubbles and crosses shadow roots, so a host listening on an ancestor hears
 * it too.
 */
export const dispatchHostEvent = <K extends HostEventType>(
  target: EventTarget,
  type: K,
  detail: HostEventDetails[K]
): void => {
  target.dispatchEvent(
    new CustomEvent(type, { detail, bubbles: true, composed: true })
  );
};

/**
 * The host's sink for notifications: the element provides it per Widget
 * Instance, and services such as tracking dispatch through it.
 */
export class HostEvents extends Context.Service<
  HostEvents,
  {
    readonly dispatch: <K extends HostEventType>(
      type: K,
      detail: HostEventDetails[K]
    ) => Effect.Effect<void>;
    /** `dispatch` for a synchronous callback, such as the legacy tracking sink. */
    readonly dispatchUnsafe: <K extends HostEventType>(
      type: K,
      detail: HostEventDetails[K]
    ) => void;
  }
>()("@stakekit/widget-next/services/host-events/HostEvents") {
  /** Dispatches on `target`, the element of this Widget Instance. */
  static layer(target: EventTarget): Layer.Layer<HostEvents> {
    return Layer.succeed(
      HostEvents,
      HostEvents.of({
        dispatch: (type, detail) =>
          Effect.sync(() => dispatchHostEvent(target, type, detail)),
        dispatchUnsafe: (type, detail) =>
          dispatchHostEvent(target, type, detail),
      })
    );
  }
}
