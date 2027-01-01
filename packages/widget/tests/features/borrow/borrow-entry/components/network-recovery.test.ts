import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { arbitrum, base } from "viem/chains";

import { BorrowNetworkRecovery } from "../../../../../src/features/borrow/borrow-entry/components/network-recovery.ts";
import { SelectChainHere } from "../../../../../src/features/wallet/components/chain-dialog.ts";
import { NetworkRecoveryMessage } from "../../../../../src/features/wallet/components/network-recovery.ts";
import { WalletKey } from "../../../../../src/features/wallet/components/wallet-key.ts";
import { WidgetInstanceKey } from "../../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../../support/wallet.ts";

describe("BorrowNetworkRecovery", () => {
  it.effect("switches to the one Borrow chain the wallet has", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(BorrowNetworkRecovery, {
        recovery: { _tag: "SwitchChain", chains: [base] },
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .send(NetworkRecoveryMessage.PressedSwitch())
        .expectExact(
          SelectChainHere.make({ chainId: base.id, intent: "Recovery" })
        )
        .resolve(SelectChainHere, Component.noop);
      assert.isFalse(s.model.pickerOpen);
    })
  );

  it.effect("opens the picker for several, and follows the selection", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(BorrowNetworkRecovery, {
        recovery: { _tag: "SwitchChain", chains: [base, arbitrum] },
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .send(NetworkRecoveryMessage.PressedSwitch())
        .send(
          NetworkRecoveryMessage.ChangedSelection({
            selection: { pendingChainId: base.id },
          })
        );
      assert.isTrue(s.model.pickerOpen);
      assert.deepStrictEqual(s.model.selection, { pendingChainId: base.id });

      s.send(NetworkRecoveryMessage.ClosedPicker());
      assert.isFalse(s.model.pickerOpen);
    })
  );
});
