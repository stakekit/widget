import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Story } from "effect/ui/testing";

import {
  WalletAddress,
  YieldId,
} from "../../../../src/domain/identity/identifiers.ts";
import { tokenString } from "../../../../src/domain/token/token.ts";
import { walletScopeOwnerKey } from "../../../../src/domain/wallet/wallet-scope.ts";
import { changedEarnEntry } from "../../../../src/features/earn/components/earn-entry-key.ts";
import { nothingEntered } from "../../../../src/features/earn/model/earn-selection/types.ts";
import { EarnEntry } from "../../../../src/features/earn/pages.ts";
import { StartedWorkflow } from "../../../../src/features/entry-intent/views.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const wallet = connectedWallet();
const owner = { address: wallet.address, network: wallet.network };

const chosen = {
  category: null,
  tokenKey: tokenString({ network: "ethereum", symbol: "ETH" }),
  yieldId: YieldId.make("ethereum-eth-lido-staking"),
};

const typedEntry = Effect.gen(function* () {
  const s = yield* Story.make(EarnEntry, {});
  s.shared(WidgetInstanceKey, yield* instanceShare()).shared(
    WalletKey,
    walletShare(wallet)
  );
  return s.send(
    changedEarnEntry({
      owner: walletScopeOwnerKey(owner),
      categoryGrouping: false,
      sort: "recommended",
      initialized: true,
      seed: null,
      chosen,
      entered: { ...nothingEntered, amountTouched: true, stakeAmount: "1.5" },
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
        assert.strictEqual(s.model?.entered.stakeAmount, "");
        assert.isFalse(s.model?.entered.amountTouched);
        assert.deepStrictEqual(s.model?.chosen, chosen);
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
      assert.strictEqual(s.model?.entered.stakeAmount, "1.5");
    })
  );
});
