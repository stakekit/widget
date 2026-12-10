import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Ref } from "effect";

import {
  AddLedgerAccount,
  OpenConnectDialog,
} from "../../../../src/features/wallet/components/connect-button.ts";
import { TrackingService } from "../../../../src/services/tracking/tracking-service.ts";
import { walletCommandIdentity } from "../../../../src/services/wallet/wallet-command-identity.ts";
import { WalletModal } from "../../../../src/services/wallet/wallet-modal.ts";
import { WalletService } from "../../../../src/services/wallet/wallet-service.ts";
import { connectedWallet } from "../../../support/wallet.ts";

/** A tracking service recording the events it is asked to report. */
const recordedTracking = Effect.map(
  Ref.make<ReadonlyArray<string>>([]),
  (tracked) => ({
    tracked,
    layer: Layer.succeed(
      TrackingService,
      TrackingService.of({
        trackEvent: (event, ..._properties) =>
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
        "connectWalletClicked",
      ]);
    })
  );
});

describe("AddLedgerAccount", () => {
  it.effect("asks the wallet for a Ledger account and reports the intent", () =>
    Effect.gen(function* () {
      const tracking = yield* recordedTracking;
      const placeholder = {
        ...connectedWallet(),
        isLedgerLive: true,
        isLedgerLiveAccountPlaceholder: true,
      };
      const requested = yield* Ref.make<ReadonlyArray<unknown>>([]);
      // Only the Ledger request is reached.
      const wallet = Layer.succeed(WalletService, {
        addLedgerAccount: (input: unknown) =>
          Ref.update(requested, (all) => [...all, input]).pipe(
            Effect.as({ _tag: "Added" })
          ),
      } as never);

      yield* AddLedgerAccount.make({
        chain: placeholder.chain,
        expected: walletCommandIdentity(placeholder),
      }).effect.pipe(
        Effect.provide(
          AddLedgerAccount.layer.pipe(
            Layer.provide(Layer.merge(wallet, tracking.layer))
          )
        )
      );

      assert.deepStrictEqual(yield* Ref.get(requested), [
        {
          expected: walletCommandIdentity(placeholder),
          targetChain: placeholder.chain,
        },
      ]);
      assert.deepStrictEqual(yield* Ref.get(tracking.tracked), [
        "addLedgerAccountClicked",
      ]);
    })
  );
});
