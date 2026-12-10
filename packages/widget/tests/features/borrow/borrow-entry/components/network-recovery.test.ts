import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import { arbitrum, base } from "viem/chains";

import {
  BorrowNetworkRecoveryMessage,
  BorrowNetworkRecoveryNoDeps,
} from "../../../../../src/features/borrow/borrow-entry/components/network-recovery.ts";
import { SelectChainHere } from "../../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../../support/instance-share.ts";

describe("BorrowNetworkRecovery", () => {
  it.effect("switches to the one Borrow chain the wallet has", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(BorrowNetworkRecoveryNoDeps, {
        recovery: { _tag: "SwitchChain", chains: [base] },
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send(BorrowNetworkRecoveryMessage.PressedSwitch())
        .expectExact(
          SelectChainHere.make({ chain: base, addLedgerAccount: false })
        )
        .resolve(SelectChainHere, Component.noop);
      assert.isFalse(s.model.pickerOpen);
    })
  );

  it.effect("opens the picker for several, and follows the selection", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(BorrowNetworkRecoveryNoDeps, {
        recovery: { _tag: "SwitchChain", chains: [base, arbitrum] },
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send(BorrowNetworkRecoveryMessage.PressedSwitch())
        .send(
          BorrowNetworkRecoveryMessage.ChangedSelection({
            selection: { pendingChainId: base.id },
          })
        );
      assert.isTrue(s.model.pickerOpen);
      assert.deepStrictEqual(s.model.selection, { pendingChainId: base.id });

      s.send(BorrowNetworkRecoveryMessage.ClosedPicker());
      assert.isFalse(s.model.pickerOpen);
    })
  );
});
