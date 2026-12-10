import { Effect, Schema, Stream } from "effect";
import { Command, Subscription } from "effect/ui";

import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import {
  type AnyTrackEventProperties,
  type TrackEventArgs,
  type TrackEventKey,
  trackEventMap,
  type TrackPageArgs,
  type TrackPageKey,
} from "../../../services/tracking/types.ts";
import { held } from "../../../shared/effect/held-schema.ts";

const TrackEventKeySchema = Schema.String.pipe(
  Schema.refine((value): value is TrackEventKey =>
    Object.hasOwn(trackEventMap, value)
  )
);

/** An event's properties: strings, lists of them, or none. */
const TrackEventPropertiesSchema = held(
  "TrackEventProperties",
  (value: unknown): value is AnyTrackEventProperties | undefined =>
    value === undefined || (typeof value === "object" && value !== null),
  Schema.UndefinedOr(
    Schema.Record(
      Schema.String,
      Schema.UndefinedOr(
        Schema.Union([Schema.String, Schema.Array(Schema.String)])
      )
    )
  )
);

/**
 * Sends a tracking event (spec §7): `TrackingService` dispatches it to the
 * host as `yield-track`. Issued through `trackEvent`, which checks the
 * event's properties.
 */
export class TrackEvent extends Command.Service<TrackEvent>()(
  "@stakekit/widget/features/tracking/TrackEvent",
  {
    args: {
      event: TrackEventKeySchema,
      properties: TrackEventPropertiesSchema,
    },
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(TrackingService, (tracking) => {
      // The properties were checked against the event by `trackEvent`.
      const send: (
        event: TrackEventKey,
        properties?: AnyTrackEventProperties
      ) => Effect.Effect<void> = tracking.trackEvent;
      return ({ event, properties }) => send(event, properties);
    })
  );
}

/**
 * Sends `event` with its properties, as a Command with no result message:
 * `$.run(trackEvent("tabClicked", { selected }))`.
 */
export const trackEvent = <Event extends TrackEventKey>(
  event: Event,
  ...[properties]: TrackEventArgs<Event>
) => TrackEvent.make({ event, properties }).pipe(Command.asNoop);

/**
 * A page component's page view (spec §7): reported once while the page shows
 * the same `page` and properties. A page that re-renders reports nothing
 * again; a change of properties, such as the yield once it loads, reports a
 * new view. Declare it in the page's `subscriptions`.
 */
export const trackPage = <Page extends TrackPageKey>(
  page: Page,
  ...properties: TrackPageArgs<Page>
): Subscription.Subscription<never, TrackingService> =>
  trackPageOf(page, JSON.stringify(properties[0] ?? null), ...properties);

/**
 * A page view reported once per `subject`, such as the yield a position's
 * page shows: properties that change for the same subject, such as its name
 * refetched, report nothing again. Declare it once the properties are known.
 */
export const trackPageOf = <Page extends TrackPageKey>(
  page: Page,
  subject: string,
  ...properties: TrackPageArgs<Page>
): Subscription.Subscription<never, TrackingService> =>
  Subscription.make("track-page", [page, subject], () =>
    Stream.fromEffect(
      TrackingService.use((tracking) =>
        tracking.trackPageView(page, ...properties)
      )
    ).pipe(Stream.drain)
  );
