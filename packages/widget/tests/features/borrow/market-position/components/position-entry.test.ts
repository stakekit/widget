import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Story } from "effect/ui/testing";

import { MarketId } from "../../../../../src/domain/borrow/ids.ts";
import { BorrowPositionActionKey } from "../../../../../src/domain/borrow/position-action-key.ts";
import { ChangedBorrowPositionIntent } from "../../../../../src/features/borrow/market-position/components/position-entry-key.ts";
import { BorrowPositionEntry } from "../../../../../src/features/borrow/market-position/components/position-entry.ts";
import type { BorrowPositionIntent } from "../../../../../src/features/borrow/market-position/model/position-intent.ts";
import {
  ChangedWalletOwner,
  StartedWorkflow,
} from "../../../../../src/features/entry-intent/views.ts";
import { WalletKey } from "../../../../../src/features/wallet/views.ts";
import {
  connectedOwner,
  owner,
  sameOwner,
  otherOwner,
} from "../../entry-owners.ts";

const intent: BorrowPositionIntent = {
  key: {
    owner,
    marketId: MarketId.make("aave-v3-ethereum-usdc"),
    actionId: Schema.decodeSync(BorrowPositionActionKey)("withdraw"),
  },
  attempt: { _tag: "Withdraw", amount: "0.1", selectedTokenAddress: null },
};

const entry = Effect.gen(function* () {
  const s = yield* Story.make(BorrowPositionEntry, {});
  return s
    .shared(WalletKey, connectedOwner)
    .send(ChangedBorrowPositionIntent.make({ intent }));
});

describe("BorrowPositionEntry", () => {
  it.effect("keeps the form the position's page sends", () =>
    Effect.gen(function* () {
      const s = yield* entry;
      assert.deepStrictEqual(s.model.intent, intent);
    })
  );

  it.effect(
    "keeps it for the same owner, and drops it for another or none",
    () =>
      Effect.gen(function* () {
        const s = yield* entry;
        // An enriched scope of the same owner (EVM address casing) keeps it.
        s.send(ChangedWalletOwner.make({ owner: sameOwner }));
        assert.deepStrictEqual(s.model.intent, intent);

        s.send(ChangedWalletOwner.make({ owner: otherOwner }));
        assert.isNull(s.model.intent);

        s.send(ChangedBorrowPositionIntent.make({ intent })).send(
          ChangedWalletOwner.make({ owner: null })
        );
        assert.isNull(s.model.intent);
      })
  );

  it.effect("is spent by a workflow its owner starts", () =>
    Effect.gen(function* () {
      const s = yield* entry;
      s.send(StartedWorkflow.make({ owner: otherOwner }));
      assert.deepStrictEqual(s.model.intent, intent);

      s.send(StartedWorkflow.make({ owner }));
      assert.isNull(s.model.intent);
    })
  );
});
