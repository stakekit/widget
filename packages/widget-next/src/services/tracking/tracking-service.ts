import { Context, Effect, Layer } from "effect";

import { config } from "../../shared/config/widget-defaults.ts";
import { WidgetConfigService } from "../config/widget-config.ts";
import { HostEvents } from "../host-events/host-events.ts";
import {
  type AnyTrackEventProperties,
  type AnyTrackPageProperties,
  type TrackEventArgs,
  type TrackEventKey,
  type TrackPageArgs,
  type TrackPageKey,
  isSentTrackEvent,
  trackEventMap,
  trackPageMap,
} from "./types.ts";

export class TrackingService extends Context.Service<TrackingService>()(
  "@stakekit/widget/services/tracking/tracking-service/TrackingService",
  {
    make: Effect.gen(function* () {
      const widgetConfig = yield* WidgetConfigService;
      const hostEvents = yield* HostEvents;
      const getVariantTracking = yield* Effect.cached(
        Effect.tryPromise({
          try: () => import("./tracking-variants.ts"),
          catch: () => undefined,
        }).pipe(
          Effect.tap((module) =>
            Effect.try({
              try: () => module.initMixpanel(config.zerion.tracking),
              catch: () => undefined,
            })
          ),
          Effect.map((module) => module.tracking),
          Effect.orElseSucceed(() => undefined)
        )
      );

      const sendEvent = Effect.fn("TrackingService.trackEvent")(
        function* (event: TrackEventKey, properties?: AnyTrackEventProperties) {
          const { hostProfile } = yield* widgetConfig.current;
          const variantTracking = hostProfile.hostTracking
            ? yield* getVariantTracking
            : undefined;
          const name = trackEventMap[event];

          if (isSentTrackEvent(name)) {
            yield* hostEvents.dispatch("yield-track", {
              event: name,
              properties: properties ?? {},
            });
          }

          yield* Effect.try({
            try: () =>
              variantTracking?.trackEvent(
                name,
                ...(properties ? [properties] : [])
              ),
            catch: () => undefined,
          });
        },
        (effect) => Effect.ignore(effect)
      );

      const sendPageView = Effect.fn("TrackingService.trackPageView")(
        function* (page: TrackPageKey, properties?: AnyTrackPageProperties) {
          const { hostProfile } = yield* widgetConfig.current;
          const variantTracking = hostProfile.hostTracking
            ? yield* getVariantTracking
            : undefined;

          yield* hostEvents.dispatch("yield-page-view", {
            page: trackPageMap[page],
            properties: properties ?? {},
          });

          yield* Effect.try({
            try: () =>
              variantTracking?.trackPageView(
                trackPageMap[page],
                ...(properties ? [properties] : [])
              ),
            catch: () => undefined,
          });
        },
        (effect) => Effect.ignore(effect)
      );

      return {
        trackEvent: <Event extends TrackEventKey>(
          event: Event,
          ...[properties]: TrackEventArgs<Event>
        ) => sendEvent(event, properties),
        trackPageView: <Page extends TrackPageKey>(
          page: Page,
          ...[properties]: TrackPageArgs<Page>
        ) => sendPageView(page, properties),
      } as const;
    }),
  }
) {
  static readonly layer = Layer.effect(TrackingService, TrackingService.make);
}
