import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Layer } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import {
  makeLedgerLiveUpdateRequiredAtom,
  walletEnabledNetworksResultAtom,
} from "../../../src/features/wallet/state/root-atom";
import { walletRuntime } from "../../../src/runtime/wallet-runtime";
import { checkLedgerLiveUpdateRequired } from "../../../src/services/wallet/internal/adapters/ledger/ledger-live-admission";
import { WalletService } from "../../../src/services/wallet/wallet-service";

describe("Ledger Live admission", () => {
  it.effect(
    "asks for the update when Ledger Live is too old while Wallet Bootstrap is still pending",
    () =>
      Effect.gen(function* () {
        const bootstrapStarted = yield* Deferred.make<void>();
        // Wallet Bootstrap starts, signals it, and never completes.
        const pendingWallet = Layer.effect(
          WalletService,
          Deferred.succeed(bootstrapStarted, undefined).pipe(
            Effect.andThen(Effect.never)
          )
        );
        const registry = yield* Effect.acquireRelease(
          Effect.sync(() =>
            AtomRegistry.make({
              initialValues: [[walletRuntime.layer, pendingWallet as never]],
            })
          ),
          (registry) => Effect.sync(() => registry.dispose())
        );
        registry.mount(walletEnabledNetworksResultAtom);
        yield* Deferred.await(bootstrapStarted);

        const updateRequired = makeLedgerLiveUpdateRequiredAtom(
          checkLedgerLiveUpdateRequired(Effect.succeed("4.23.1"))
        );
        registry.mount(updateRequired);
        const admission = yield* AtomRegistry.getResult(
          registry,
          updateRequired
        );

        expect(admission).toBe(true);
        expect(
          AsyncResult.isInitial(registry.get(walletEnabledNetworksResultAtom))
        ).toBe(true);
      }).pipe(Effect.scoped)
  );
});
