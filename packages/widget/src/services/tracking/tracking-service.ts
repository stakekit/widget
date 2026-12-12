import { Context, Effect, Layer } from "effect";

import type {
  SKTrackEventDetail,
  SKTrackPageDetail,
} from "../../domain/tracking/contract.ts";
import { config } from "../../shared/config/widget-defaults.ts";
import { WidgetConfigService } from "../config/widget-config.ts";
import { HostEvents } from "../host-events/host-events.ts";

/**
 * Reports tracked events and page views (spec §7): to the host as
 * `yield-track` and `yield-page-view`, and, for a host profile that tracks,
 * to its Mixpanel copy. Build a detail with `trackEventDetail` or
 * `trackPageDetail`, which check the properties against the name.
 */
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
      const variantTracking = Effect.flatMap(
        widgetConfig.current,
        ({ hostProfile }) =>
          hostProfile.hostTracking ? getVariantTracking : Effect.undefined
      );

      const trackEvent = Effect.fn("TrackingService.trackEvent")(
        function* (detail: SKTrackEventDetail) {
          const variant = yield* variantTracking;
          yield* hostEvents.dispatch("yield-track", detail);
          yield* Effect.try({
            try: () => variant?.trackEvent(detail.event, detail.properties),
            catch: () => undefined,
          });
        },
        (effect) => Effect.ignore(effect)
      );

      const trackPageView = Effect.fn("TrackingService.trackPageView")(
        function* (detail: SKTrackPageDetail) {
          const variant = yield* variantTracking;
          yield* hostEvents.dispatch("yield-page-view", detail);
          yield* Effect.try({
            try: () => variant?.trackPageView(detail.page, detail.properties),
            catch: () => undefined,
          });
        },
        (effect) => Effect.ignore(effect)
      );

      return { trackEvent, trackPageView } as const;
    }),
  }
) {
  static readonly layer = Layer.effect(TrackingService, TrackingService.make);
}
