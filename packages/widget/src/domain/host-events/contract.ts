/*
 * The notifications `<yield-widget>` dispatches to its host (spec §2): one
 * map the element's dispatch and the published `YieldWidgetEventMap` both
 * read, so the events the widget sends are the events a host is told about.
 */
import type {
  SKTrackEventDetail,
  SKTrackPageDetail,
} from "../tracking/contract.js";

/** A Host Configuration value the widget ignored, rejected or dropped. */
export type ConfigurationIssue = {
  /** The field, dotted for a nested value (`appearance.colors.light.accent`). */
  readonly path: string;
  readonly message: string;
};

/** The connected wallet's chain and the chains it can switch to. */
export type ChainState = {
  readonly selectedChainId: number;
  readonly chainIds: ReadonlyArray<number>;
};

/** An External Transaction Request the host holds and Yield has no record of. */
type UntrackedExternalRequest = {
  /** The ID the host wallet returned for the request. */
  readonly externalId: string;
  /** The Yield transaction the request executes. */
  readonly transactionId: string;
  /** The HTTP status Yield refused it with: 409 or 412. */
  readonly status: number;
};

/**
 * Every event the element dispatches, by DOM event name, with its `detail`.
 * Each is a `CustomEvent` that bubbles and crosses shadow roots. Only
 * `yield-done` is cancelable.
 */
export type HostEventDetails = {
  /** A tracked widget event, by its display name, with its properties. */
  readonly "yield-track": SKTrackEventDetail;
  /** A tracked widget page, by its display name, with its properties. */
  readonly "yield-page-view": SKTrackPageDetail;
  /** The initial mount animation finished. */
  readonly "yield-mount-animation-complete": null;
  /**
   * The chain the connected wallet is on and the chains it can switch to, for
   * a host picker in the `chain-picker` slot. Dispatched when either changes,
   * never for a Raw External Provider: its networks have no public chain ID.
   */
  readonly "yield-chain-state": ChainState;
  /**
   * The Host Configuration was rejected, or a change cannot apply. A rejected
   * initial configuration shows the widget-unavailable notice; a rejected
   * update keeps what applied before.
   */
  readonly "yield-config-error": {
    readonly issues: ReadonlyArray<ConfigurationIssue>;
  };
  /**
   * The user pressed Done on a yield flow's Complete page. With
   * `preventDefault()` the host leaves the page itself, and the widget does
   * not finish the flow.
   */
  readonly "yield-done": { readonly yieldId: string };
  /** A value was dropped or a change was ignored; the rest applies. */
  readonly "yield-config-warning": ConfigurationIssue;
  /**
   * Yield refused to register a request the host wallet holds, so it will not
   * track what the wallet broadcasts for it. The widget sends it once per
   * request, at the first refusal, never for a failure that may pass.
   */
  readonly "yield-external-request-untracked": UntrackedExternalRequest;
  /** The widget failed, or does not render (a second widget on the page). */
  readonly "yield-error": { readonly message: string };
};

export type HostEventType = keyof HostEventDetails;
