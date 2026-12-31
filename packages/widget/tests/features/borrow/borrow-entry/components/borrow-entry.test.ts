import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";

import { MarketId } from "../../../../../src/domain/borrow/ids.ts";
import { ChangedBorrowForm } from "../../../../../src/features/borrow/borrow-entry/components/borrow-entry-key.ts";
import { BorrowEntry } from "../../../../../src/features/borrow/borrow-entry/components/borrow-entry.ts";
import type { BorrowFormState } from "../../../../../src/features/borrow/borrow-entry/model/borrow-form.ts";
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

const form: BorrowFormState = {
  owner,
  intent: {
    borrowAmount: "25",
    collateralAmount: "1",
    selectedCollateralTokenId: null,
    selectedMarketId: MarketId.make("aave-v3-ethereum-usdc"),
  },
  catalogResetNotice: false,
};

const entry = Effect.gen(function* () {
  const s = yield* Story.make(BorrowEntry, {});
  return s
    .shared(WalletKey, connectedOwner)
    .send(ChangedBorrowForm.make({ form }));
});

describe("BorrowEntry", () => {
  it.effect("keeps the form the Borrow page sends", () =>
    Effect.gen(function* () {
      const s = yield* entry;
      assert.deepStrictEqual(s.model.form, form);
    })
  );

  it.effect(
    "keeps the form for the same owner, and starts over for another or none",
    () =>
      Effect.gen(function* () {
        const s = yield* entry;
        // An enriched scope of the same owner (EVM address casing) keeps it.
        s.send(ChangedWalletOwner.make({ owner: sameOwner }));
        assert.deepStrictEqual(s.model.form, form);

        s.send(ChangedWalletOwner.make({ owner: otherOwner }));
        assert.isNull(s.model.form);

        s.send(ChangedBorrowForm.make({ form })).send(
          ChangedWalletOwner.make({ owner: null })
        );
        assert.isNull(s.model.form);
      })
  );

  it.effect(
    "spends the amounts of the owner whose workflow started, keeping the market",
    () =>
      Effect.gen(function* () {
        const s = yield* entry;
        s.send(StartedWorkflow.make({ owner: otherOwner }));
        assert.deepStrictEqual(s.model.form, form);

        s.send(StartedWorkflow.make({ owner }));
        assert.deepStrictEqual(s.model.form, {
          ...form,
          intent: { ...form.intent, borrowAmount: "0", collateralAmount: "0" },
        });
      })
  );
});

describe("BorrowEntry in the shell", () => {
  it.effect(
    "keeps the form while no Borrow page shows, as Earn's entry does",
    () =>
      Effect.gen(function* () {
        const s = yield* entry;
        // The shell owns it above the routes: leaving Borrow sends it nothing
        // and the same wallet's form is there on the way back.
        s.send(ChangedWalletOwner.make({ owner }));
        assert.deepStrictEqual(s.model.form, form);
      })
  );
});
