import { Context, Effect, Layer } from "effect";

import type {
  HostEventDetails,
  HostEventType,
} from "../../domain/host-events/contract.ts";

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
