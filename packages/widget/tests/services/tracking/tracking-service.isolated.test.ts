import { beforeEach, describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Layer } from "effect";
import { vi } from "vitest";

import { HostEvents } from "../../../src/services/host-events/host-events.ts";
import { TrackingService } from "../../../src/services/tracking/tracking-service.ts";
import { widgetConfigLayer } from "../../support/widget-config.ts";

const variantTracking = vi.hoisted(() => ({
  initMixpanel: vi.fn(),
  trackEvent: vi.fn(),
  trackPageView: vi.fn(),
}));

const variantModule = {
  initMixpanel: variantTracking.initMixpanel,
  tracking: {
    trackEvent: variantTracking.trackEvent,
    trackPageView: variantTracking.trackPageView,
  },
};

/** Registers a load of the Mixpanel chunk for the next import of it. */
const mockVariantLoad = (load: () => Promise<typeof variantModule>) =>
  vi.doMock("../../../src/services/tracking/tracking-variants.ts", load);

const eventually = (assertion: () => void) =>
  Effect.promise(() => vi.waitFor(assertion));

const transaction = (txId: string) => ({
  network: "ethereum" as const,
  txId,
  yieldId: "ethereum-eth-lido-staking",
});

describe("tracking service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVariantLoad(() => Promise.resolve(variantModule));
  });

  it.effect(
    "sends events and page views to the host as yield-track and yield-page-view",
    () =>
      Effect.gen(function* () {
        const element = new EventTarget();
        const received: Array<readonly [string, unknown]> = [];
        for (const type of ["yield-track", "yield-page-view"]) {
          element.addEventListener(type, (event) => {
            if (event instanceof CustomEvent)
              received.push([type, event.detail]);
          });
        }
        const layer = TrackingService.layer.pipe(
          Layer.provide([
            widgetConfigLayer({ apiKey: "test-api-key", variant: "default" }),
            HostEvents.layer(element),
          ])
        );

        yield* TrackingService.use((tracking) =>
          Effect.gen(function* () {
            yield* tracking.trackEvent({
              event: "Transaction signed",
              properties: transaction("first"),
            });
            yield* tracking.trackPageView({
              page: "Position details",
              properties: { yield: "Test yield" },
            });
            yield* tracking.trackPageView({
              page: "Positions",
              properties: {},
            });
          })
        ).pipe(Effect.provide(layer));

        expect(received).toEqual([
          [
            "yield-track",
            { event: "Transaction signed", properties: transaction("first") },
          ],
          [
            "yield-page-view",
            { page: "Position details", properties: { yield: "Test yield" } },
          ],
          ["yield-page-view", { page: "Positions", properties: {} }],
        ]);
        expect(variantTracking.initMixpanel).not.toHaveBeenCalled();
      })
  );

  it.effect("initializes variant tracking once during layer construction", () =>
    Effect.gen(function* () {
      const layer = TrackingService.layer.pipe(
        Layer.provide([
          widgetConfigLayer({ apiKey: "test-api-key", variant: "zerion" }),
          HostEvents.layer(new EventTarget()),
        ])
      );

      yield* TrackingService.use((tracking) =>
        Effect.all([
          tracking.trackEvent({
            event: "Transaction signed",
            properties: transaction("first"),
          }),
          tracking.trackEvent({
            event: "Transaction submitted",
            properties: transaction("second"),
          }),
          tracking.trackPageView({ page: "Positions", properties: {} }),
          eventually(() =>
            expect(variantTracking.trackPageView).toHaveBeenCalled()
          ),
        ])
      ).pipe(Effect.provide(layer));

      expect(variantTracking.initMixpanel).toHaveBeenCalledTimes(1);
      expect(variantTracking.trackEvent).toHaveBeenNthCalledWith(
        1,
        "Transaction signed",
        transaction("first")
      );
      expect(variantTracking.trackEvent).toHaveBeenNthCalledWith(
        2,
        "Transaction submitted",
        transaction("second")
      );
      expect(variantTracking.trackPageView).toHaveBeenCalledWith(
        "Positions",
        {}
      );
    })
  );

  it.effect(
    "reports a page view the user left before the Mixpanel chunk loaded",
    () =>
      Effect.gen(function* () {
        const chunk = Promise.withResolvers<typeof variantModule>();
        mockVariantLoad(() => chunk.promise);
        const element = new EventTarget();
        const pages: Array<unknown> = [];
        element.addEventListener("yield-page-view", (event) => {
          if (event instanceof CustomEvent) pages.push(event.detail);
        });
        const layer = TrackingService.layer.pipe(
          Layer.provide([
            widgetConfigLayer({ apiKey: "test-api-key", variant: "zerion" }),
            HostEvents.layer(element),
          ])
        );

        yield* TrackingService.use((tracking) =>
          Effect.gen(function* () {
            const page = yield* tracking
              .trackPageView({ page: "Positions", properties: {} })
              .pipe(Effect.forkChild({ startImmediately: true }));
            // The page unmounts, which ends what it runs.
            yield* Fiber.interrupt(page);
            expect(pages).toEqual([{ page: "Positions", properties: {} }]);
            expect(variantTracking.trackPageView).not.toHaveBeenCalled();

            chunk.resolve(variantModule);
            yield* eventually(() =>
              expect(variantTracking.trackPageView).toHaveBeenCalledWith(
                "Positions",
                {}
              )
            );
          })
        ).pipe(Effect.provide(layer));
      })
  );

  it.effect("loads the Mixpanel chunk again after a failed load", () =>
    Effect.gen(function* () {
      const load = vi
        .fn<() => Promise<typeof variantModule>>()
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValue(variantModule);
      mockVariantLoad(load);
      const layer = TrackingService.layer.pipe(
        Layer.provide([
          widgetConfigLayer({ apiKey: "test-api-key", variant: "zerion" }),
          HostEvents.layer(new EventTarget()),
        ])
      );

      yield* TrackingService.use((tracking) =>
        Effect.gen(function* () {
          yield* tracking.trackEvent({
            event: "Transaction signed",
            properties: transaction("first"),
          });
          yield* eventually(() => expect(load).toHaveBeenCalledTimes(1));
          // Later events, however many it takes for the failure to settle.
          yield* tracking
            .trackEvent({
              event: "Transaction submitted",
              properties: transaction("second"),
            })
            .pipe(
              Effect.andThen(Effect.yieldNow),
              Effect.repeat({
                until: () => variantTracking.trackEvent.mock.calls.length > 0,
              })
            );
        })
      ).pipe(Effect.provide(layer));

      expect(load).toHaveBeenCalledTimes(2);
      expect(variantTracking.trackEvent).toHaveBeenCalledWith(
        "Transaction submitted",
        transaction("second")
      );
    })
  );
});
