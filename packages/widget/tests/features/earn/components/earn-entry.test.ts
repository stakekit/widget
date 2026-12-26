import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Story } from "effect/ui/testing";

import {
  WalletAddress,
  YieldId,
} from "../../../../src/domain/identity/identifiers.ts";
import { changedEarnIntent } from "../../../../src/features/earn/components/earn-entry-key.ts";
import { makeDefaultEarnIntent } from "../../../../src/features/earn/model/earn-selection/types.ts";
import { EarnEntry } from "../../../../src/features/earn/pages.ts";
import { StartedWorkflow } from "../../../../src/features/entry-intent/views.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const wallet = connectedWallet();
const owner = { address: wallet.address, network: wallet.network };

const typedEntry = Effect.gen(function* () {
  const s = yield* Story.make(EarnEntry, {});
  s.shared(WidgetInstanceKey, yield* instanceShare()).shared(
    WalletKey,
    walletShare(wallet)
  );
  return s.send(
    changedEarnIntent({
      ...makeDefaultEarnIntent(null),
      amountTouched: true,
      stakeAmount: "1.5",
      selectedYieldId: YieldId.make("ethereum-eth-lido-staking"),
    })
  );
});

describe("EarnEntry", () => {
  it.effect(
    "spends the amount when its owner's workflow starts, keeping the yield",
    () =>
      Effect.gen(function* () {
        const s = yield* typedEntry;
        s.send(StartedWorkflow.make({ owner }));
        assert.strictEqual(s.model?.intent.stakeAmount, "");
        assert.isFalse(s.model?.intent.amountTouched);
        assert.strictEqual(
          s.model?.intent.selectedYieldId,
          YieldId.make("ethereum-eth-lido-staking")
        );
      })
  );

  it.effect("keeps the amount when another owner's workflow starts", () =>
    Effect.gen(function* () {
      const s = yield* typedEntry;
      s.send(
        StartedWorkflow.make({
          owner: {
            ...owner,
            address: Schema.decodeSync(WalletAddress)(
              "0x0000000000000000000000000000000000000002"
            ),
          },
        })
      );
      assert.strictEqual(s.model?.intent.stakeAmount, "1.5");
    })
  );
});
