import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";

import {
  WalletState,
  WalletStateMessage,
} from "../../../../src/features/wallet/components/wallet-state.ts";
import { disconnectedLedgerConnectorState } from "../../../../src/services/wallet/wallet-state.ts";
import { connectedWallet } from "../../../support/wallet.ts";

describe("WalletState", () => {
  it.effect("shares a disconnected wallet until the wallets start", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(WalletState, {});

      assert.isFalse(s.model.ready);
      assert.strictEqual(s.model.connection.status, "disconnected");
    })
  );

  it.effect("follows the wallet service's state", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(WalletState, {});
      const connection = connectedWallet();

      s.send(
        WalletStateMessage.ChangedWallet({
          state: { connection, ledger: disconnectedLedgerConnectorState },
        })
      );

      assert.isTrue(s.model.ready);
      assert.strictEqual(s.model.connection, connection);
    })
  );

  it.effect(
    "shares whether the host's chain is enabled and whether any network is",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(WalletState, {});

        s.send(
          WalletStateMessage.ChangedExternalProviderChains({ enabled: false })
        ).send(WalletStateMessage.ReadEnabledNetworks({ none: true }));

        assert.isFalse(s.model.externalProviderChainsEnabled);
        assert.isTrue(s.model.noEnabledNetworks);
      })
  );

  it.effect(
    "tells a Widget that goes on without a wallet until one starts",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(WalletState, {});

        s.send(WalletStateMessage.StartedWithoutWallet());
        assert.isTrue(s.model.unavailable);
        assert.isFalse(s.model.ready);

        s.send(
          WalletStateMessage.ChangedWallet({
            state: {
              connection: connectedWallet(),
              ledger: disconnectedLedgerConnectorState,
            },
          })
        );
        assert.isFalse(s.model.unavailable);
      })
  );
});
