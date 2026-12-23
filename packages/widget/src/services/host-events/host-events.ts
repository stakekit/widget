import { Context, Effect, Layer } from "effect";

import type {
  HostEventDetails,
  HostEventType,
} from "../../domain/host-events/contract.ts";

/**
 * Dispatches a host event on `target` (the element): a `CustomEvent` that
 * bubbles and crosses shadow roots, so a host listening on an ancestor hears
 * it too. False when the host prevented what the widget does next, which only
 * `yield-done` allows.
 */
export const dispatchHostEvent = <K extends HostEventType>(
  target: EventTarget,
  type: K,
  detail: HostEventDetails[K]
): boolean =>
  target.dispatchEvent(
    new CustomEvent(type, {
      detail,
      bubbles: true,
      cancelable: type === "yield-done",
      composed: true,
    })
  );

/**
 * The host's sink for notifications: the element provides it per Widget
 * Instance, and services such as tracking dispatch through it.
 */
export class HostEvents extends Context.Service<
  HostEvents,
  {
    /** False when the host prevented what the widget does next. */
    readonly dispatch: <K extends HostEventType>(
      type: K,
      detail: HostEventDetails[K]
    ) => Effect.Effect<boolean>;
  }
>()("@stakekit/widget/services/host-events/host-events/HostEvents") {
  /** Dispatches on `target`, the element of this Widget Instance. */
  static layer(target: EventTarget): Layer.Layer<HostEvents> {
    return Layer.succeed(
      HostEvents,
      HostEvents.of({
        dispatch: (type, detail) =>
          Effect.sync(() => dispatchHostEvent(target, type, detail)),
      })
    );
  }
}
