import { Context, Duration, Effect, Exit, Layer } from "effect";

import type {
  SKTrackEventDetail,
  SKTrackPageDetail,
} from "../../domain/tracking/contract.ts";
import { config } from "../../shared/config/widget-defaults.ts";
import { WidgetConfigService } from "../config/widget-config.ts";
import { HostEvents } from "../host-events/host-events.ts";
import type { tracking } from "./tracking-variants.ts";

/**
 * Reports tracked events and page views (spec §7): to the host as
 * `yield-track` and `yield-page-view`, and, for a host profile that tracks,
 * to its Mixpanel copy. The copy waits for its chunk in the service's own
 * scope, so neither the host nor a page the user leaves waits for it. Build a
 * detail with `trackEventDetail` or `trackPageDetail`, which check the
 * properties against the name.
 */
export class TrackingService extends Context.Service<TrackingService>()(
  "@stakekit/widget/services/tracking/tracking-service/TrackingService",
  {
    make: Effect.gen(function* () {
      const widgetConfig = yield* WidgetConfigService;
      const hostEvents = yield* HostEvents;
      const scope = yield* Effect.scope;
      // A failed load is not kept, so the next report loads again; a failed
      // initialization is, as `undefined`.
      const loadVariantTracking = yield* Effect.cachedWithTTL(
        Effect.tryPromise({
          try: () => import("./tracking-variants.ts"),
          catch: () => undefined,
        }).pipe(
          Effect.flatMap((module) =>
            Effect.try({
              try: () => {
                module.initMixpanel(config.zerion.tracking);
                return module.tracking;
              },
              catch: () => undefined,
            }).pipe(Effect.orElseSucceed(() => undefined))
          )
        ),
        (exit) => (Exit.isSuccess(exit) ? Duration.infinity : Duration.zero)
      );

      const copyToVariant = Effect.fn("TrackingService.copyToVariant")(
        function* (report: (variant: typeof tracking) => void) {
          const { hostProfile } = yield* widgetConfig.current;
          if (!hostProfile.hostTracking) return;
          yield* loadVariantTracking.pipe(
            Effect.flatMap((variant) =>
              Effect.try({
                try: () => {
                  if (variant !== undefined) report(variant);
                },
                catch: () => undefined,
              })
            ),
            Effect.ignore,
            Effect.forkIn(scope, { startImmediately: true })
          );
        }
      );

      const trackEvent = Effect.fn("TrackingService.trackEvent")(function* (
        detail: SKTrackEventDetail
      ) {
        yield* hostEvents.dispatch("yield-track", detail);
        yield* copyToVariant((variant) =>
          variant.trackEvent(detail.event, detail.properties)
        );
      });

      const trackPageView = Effect.fn("TrackingService.trackPageView")(
        function* (detail: SKTrackPageDetail) {
          yield* hostEvents.dispatch("yield-page-view", detail);
          yield* copyToVariant((variant) =>
            variant.trackPageView(detail.page, detail.properties)
          );
        }
      );

      return { trackEvent, trackPageView } as const;
    }),
  }
) {
  static readonly layer = Layer.effect(TrackingService, TrackingService.make);
}
