import { beforeEach, describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { vi } from "vitest";

import { HostEvents } from "../../../src/services/host-events/host-events.ts";
import { TrackingService } from "../../../src/services/tracking/tracking-service.ts";
import { widgetConfigLayer } from "../../support/widget-config.ts";

const variantTracking = vi.hoisted(() => ({
  initMixpanel: vi.fn(),
  trackEvent: vi.fn(),
  trackPageView: vi.fn(),
}));

vi.mock("../../../src/services/tracking/tracking-variants.ts", () => ({
  initMixpanel: variantTracking.initMixpanel,
  tracking: {
    trackEvent: variantTracking.trackEvent,
    trackPageView: variantTracking.trackPageView,
  },
}));

const transaction = (txId: string) => ({
  network: "ethereum" as const,
  txId,
  yieldId: "ethereum-eth-lido-staking",
});

describe("tracking service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
