import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";

import { OpenConnectDialog } from "../../../../src/features/wallet/components/connect-button.ts";
import { TrackingService } from "../../../../src/services/tracking/tracking-service.ts";
import { WalletModal } from "../../../../src/services/wallet/wallet-modal.ts";

/** A tracking service recording the events it is asked to report. */
const recordedTracking = Effect.map(
  Ref.make<ReadonlyArray<string>>([]),
  (tracked) => ({
    tracked,
    layer: Layer.succeed(
      TrackingService,
      TrackingService.of({
        trackEvent: ({ event }) =>
          Ref.update(tracked, (events) => [...events, event]),
        trackPageView: () => Effect.void,
      })
    ),
  })
);

describe("OpenConnectDialog", () => {
  it.effect("opens the wallet picker and reports the intent", () =>
    Effect.gen(function* () {
      const tracking = yield* recordedTracking;

      yield* Effect.gen(function* () {
        const modal = yield* WalletModal;
        yield* OpenConnectDialog.make().effect;

        assert.isTrue(yield* modal.connectOpen.current);
      }).pipe(
        Effect.provide(
          OpenConnectDialog.layer.pipe(
            Layer.provideMerge(Layer.merge(WalletModal.layer, tracking.layer))
          )
        )
      );

      assert.deepStrictEqual(yield* Ref.get(tracking.tracked), [
        "Connect wallet clicked",
      ]);
    })
  );
});
