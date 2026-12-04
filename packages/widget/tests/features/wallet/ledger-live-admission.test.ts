import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import {
  makeLedgerLiveUpdateRequiredAtom,
  walletEnabledNetworksResultAtom,
} from "../../../src/features/wallet/state/root-atom";
import { checkLedgerLiveUpdateRequired } from "../../../src/services/wallet/internal/adapters/ledger/ledger-live-admission";

describe("Ledger Live admission", () => {
  it.effect(
    "asks for the update when Ledger Live is too old, though Wallet Bootstrap never completes",
    () =>
      Effect.gen(function* () {
        const registry = AtomRegistry.make();
        const updateRequired = makeLedgerLiveUpdateRequiredAtom(
          checkLedgerLiveUpdateRequired(Effect.succeed("4.23.1"))
        );
        registry.mount(updateRequired);
        registry.mount(walletEnabledNetworksResultAtom);

        const admission = yield* AtomRegistry.getResult(
          registry,
          updateRequired
        );

        expect(
          AsyncResult.isSuccess(registry.get(walletEnabledNetworksResultAtom))
        ).toBe(false);
        expect(admission).toBe(true);
      })
  );
});
