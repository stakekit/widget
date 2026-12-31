import { Effect, Schema, Stream, Predicate } from "effect";
import { Command, Subscription } from "effect/ui";

import type { SKTrackEventDetail } from "../../../domain/tracking/contract.ts";
import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import {
  type TrackEventArgs,
  trackEventDetail,
  type TrackPageArgs,
  trackPageDetail,
} from "../../../services/tracking/types.ts";
import { held } from "../../../shared/effect/held-schema.ts";

/**
 * A `yield-track` detail as `trackEvent` builds it, its properties checked
 * against its event: strings, lists of them, or none.
 */
const TrackEventDetailSchema = held(
  "TrackEventDetail",
  (value: unknown): value is SKTrackEventDetail =>
    Predicate.isObjectOrArray(value),
  Schema.Struct({
    event: Schema.String,
    properties: Schema.Record(
      Schema.String,
      Schema.UndefinedOr(
        Schema.Union([Schema.String, Schema.Array(Schema.String)])
      )
    ),
  })
);

/**
 * Sends a tracking event (spec §7): `TrackingService` dispatches it to the
 * host as `yield-track`. Issued through `trackEvent`.
 */
export class TrackEvent extends Command.Service<TrackEvent>()(
  "@stakekit/widget/features/tracking/TrackEvent",
  { args: { detail: TrackEventDetailSchema } }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      TrackingService,
      (tracking) =>
        ({ detail }: { readonly detail: SKTrackEventDetail }) =>
          tracking.trackEvent(detail)
    )
  );
}

/**
 * Sends `event` with its properties, as a Command with no result message:
 * `$.run(trackEvent("Tab clicked", { selected }))`.
 */
export const trackEvent = (...args: TrackEventArgs) =>
  TrackEvent.make({ detail: trackEventDetail(...args) }).pipe(Command.asNoop);

const encodePageProperties = Schema.encodeSync(
  Schema.fromJsonString(Schema.Unknown)
);

/**
 * A page component's page view (spec §7): reported once while the page shows
 * the same `page` and properties. A page that re-renders reports nothing
 * again; a change of properties, such as the yield once it loads, reports a
 * new view. Declare it in the page's `subscriptions`.
 */
export const trackPage = (
  ...args: TrackPageArgs
): Subscription.Subscription<never, TrackingService> =>
  trackPageOf(encodePageProperties(args[1] ?? null), ...args);

/**
 * A page view reported once per `subject`, such as the yield a position's
 * page shows: properties that change for the same subject, such as its name
 * refetched, report nothing again. Declare it once the properties are known.
 */
export const trackPageOf = (
  subject: string,
  ...args: TrackPageArgs
): Subscription.Subscription<never, TrackingService> =>
  Subscription.make("track-page", [args[0], subject], () =>
    Stream.fromEffect(
      TrackingService.use((tracking) =>
        tracking.trackPageView(trackPageDetail(...args))
      )
    ).pipe(Stream.drain)
  );
