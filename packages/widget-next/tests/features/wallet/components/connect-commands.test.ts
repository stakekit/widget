import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";

import { TrackingService } from "#legacy/services/tracking/tracking-service.ts";
import { WalletModal } from "#legacy/services/wallet/wallet-modal.ts";

import { OpenConnectDialog } from "../../../../src/features/wallet/components/connect-button.ts";

describe("OpenConnectDialog", () => {
  it.effect("opens the wallet picker and reports the intent", () =>
    Effect.gen(function* () {
      const tracked = yield* Ref.make<ReadonlyArray<string>>([]);
      const tracking = Layer.succeed(
        TrackingService,
        TrackingService.of({
          trackEvent: (event, ..._properties) =>
            Ref.update(tracked, (events) => [...events, event]),
          trackPageView: () => Effect.void,
        })
      );

      yield* Effect.gen(function* () {
        const modal = yield* WalletModal;
        yield* OpenConnectDialog.make().effect;

        assert.isTrue(yield* modal.connectOpen.current);
      }).pipe(
        Effect.provide(
          OpenConnectDialog.layer.pipe(
            Layer.provideMerge(Layer.merge(WalletModal.layer, tracking))
          )
        )
      );

      assert.deepStrictEqual(yield* Ref.get(tracked), ["connectWalletClicked"]);
    })
  );
});
