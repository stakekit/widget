import { Effect, Layer, Ref } from "effect";

import type {
  SKTrackEventDetail,
  SKTrackPageDetail,
} from "../../../src/domain/tracking/contract.ts";
import { TrackingService } from "../../../src/services/tracking/tracking-service.ts";

export type TestTrackingOptions = Readonly<{
  readonly trackEvent?: (detail: SKTrackEventDetail) => Effect.Effect<void>;
}>;

export const makeTestTracking = Effect.fn("makeTestTracking")(function* (
  options: TestTrackingOptions = {}
) {
  const events = yield* Ref.make<ReadonlyArray<SKTrackEventDetail>>([]);
  const pageViews = yield* Ref.make<ReadonlyArray<SKTrackPageDetail>>([]);
  const service = TrackingService.of({
    trackEvent: (detail) =>
      Ref.update(events, (current) => [...current, detail]).pipe(
        Effect.andThen(options.trackEvent?.(detail) ?? Effect.void)
      ),
    trackPageView: (detail) =>
      Ref.update(pageViews, (current) => [...current, detail]),
  });

  return {
    clear: Effect.all([Ref.set(events, []), Ref.set(pageViews, [])], {
      discard: true,
    }),
    layer: Layer.succeed(TrackingService, service),
    service,
    trackedEvents: Ref.get(events),
    trackedPageViews: Ref.get(pageViews),
  } as const;
});
