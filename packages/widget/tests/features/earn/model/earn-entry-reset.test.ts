import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import {
  ValidatorAddress,
  WalletAddress,
  YieldId,
} from "../../../../src/domain/identity/identifiers.ts";
import { tokenString } from "../../../../src/domain/token/token.ts";
import type { EarnEntryState } from "../../../../src/features/earn/model/earn-selection/entry-state.ts";
import { clearEarnEntryAmounts } from "../../../../src/features/earn/model/earn-selection/entry-state.ts";
import { nothingEntered } from "../../../../src/features/earn/model/earn-selection/types.ts";

const owner = {
  address: Schema.decodeSync(WalletAddress)(
    "0x9999999999999999999999999999999999999999"
  ),
  network: "ethereum",
} as EarnEntryState["owner"];

const settledEntry: EarnEntryState = {
  categoryGrouping: false,
  sort: "recommended",
  initialized: true,
  seed: null,
  chosen: null,
  entered: nothingEntered,
  owner,
};

describe("Earn Entry amount clearing on workflow start", () => {
  it("returns the previous state when there is nothing left to clear", () => {
    expect(clearEarnEntryAmounts(settledEntry)).toBe(settledEntry);
  });

  it("clears the entered amount but keeps what the workflow executes against", () => {
    const chosen = {
      category: null,
      tokenKey: tokenString({ network: "ethereum", symbol: "ETH" }),
      yieldId: Schema.decodeSync(YieldId)("ethereum-eth-lido-staking"),
    };
    const touched: EarnEntryState = {
      ...settledEntry,
      chosen,
      entered: { ...nothingEntered, stakeAmount: "12", useMaxAmount: true },
    };

    expect(clearEarnEntryAmounts(touched)).toStrictEqual({
      ...settledEntry,
      chosen,
    });
  });

  it("keeps the initialization seed the selection was resolved from", () => {
    const seeded: EarnEntryState = {
      ...settledEntry,
      seed: {
        accountId: null,
        balanceId: null,
        network: null,
        pendingaction: null,
        tab: null,
        token: null,
        validator: Schema.decodeSync(ValidatorAddress)("validator-a"),
        yieldId: Schema.decodeSync(YieldId)("seeded-yield"),
      },
      entered: {
        ...nothingEntered,
        requestedValidator: "validator-a",
        stakeAmount: "5",
      },
    };

    expect(clearEarnEntryAmounts(seeded)).toStrictEqual({
      ...seeded,
      entered: { ...seeded.entered, stakeAmount: "" },
    });
  });
});
