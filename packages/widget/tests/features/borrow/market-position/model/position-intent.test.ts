import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  MarketId,
  TokenAddress,
} from "../../../../../src/domain/borrow/ids.ts";
import { BorrowPositionActionKey } from "../../../../../src/domain/borrow/position-action-key.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import {
  type BorrowPositionFormKey,
  changedRepayIntent,
  changedWithdrawIntent,
  intentAfterWorkflowStart,
  intentKeptFor,
  repayIntentOf,
  withdrawIntentOf,
} from "../../../../../src/features/borrow/market-position/model/position-intent.ts";

const owner = {
  address: Schema.decodeSync(WalletAddress)(
    "0x1111111111111111111111111111111111111111"
  ),
  network: "ethereum" as const,
};
const otherOwner = {
  ...owner,
  address: Schema.decodeSync(WalletAddress)(
    "0x0000000000000000000000000000000000000002"
  ),
};
const repayKey: BorrowPositionFormKey = {
  owner,
  marketId: MarketId.make("aave-v3-ethereum-usdc"),
  actionId: Schema.decodeSync(BorrowPositionActionKey)("repay-0xusdc"),
};
const withdrawKey: BorrowPositionFormKey = {
  ...repayKey,
  actionId: Schema.decodeSync(BorrowPositionActionKey)("withdraw"),
};
const wbtc = Schema.decodeSync(TokenAddress)(
  "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599"
);

describe("Market position intent", () => {
  it("keeps each change of the form it was entered in", () => {
    const amount = changedRepayIntent(null, repayKey, {
      type: "amount/set",
      amount: "25.50",
    });
    const repayAll = changedRepayIntent(amount, repayKey, {
      type: "repayAll/set",
      repayAll: true,
    });

    expect(repayIntentOf(repayAll, repayKey)).toEqual({
      amount: "25.5",
      repayAll: true,
    });
  });

  it("starts another action's or another market's form fresh", () => {
    const repay = changedRepayIntent(null, repayKey, {
      type: "amount/set",
      amount: "25",
    });

    expect(withdrawIntentOf(repay, withdrawKey)).toEqual({
      amount: "0",
      selectedTokenAddress: null,
    });
    expect(
      repayIntentOf(repay, {
        ...repayKey,
        marketId: MarketId.make("aave-v3-ethereum-dai"),
      })
    ).toEqual({ amount: "0", repayAll: false });

    // Entering the withdrawal replaces the repayment: one form at a time.
    const withdraw = changedWithdrawIntent(repay, withdrawKey, {
      type: "amount/set",
      amount: "0.1",
    });
    expect(repayIntentOf(withdraw, repayKey)).toEqual({
      amount: "0",
      repayAll: false,
    });
  });

  it("clears the withdrawal amount when the token changes", () => {
    const withdraw = changedWithdrawIntent(null, withdrawKey, {
      type: "amount/set",
      amount: "0.25",
    });

    expect(
      withdrawIntentOf(
        changedWithdrawIntent(withdraw, withdrawKey, {
          type: "token/select",
          tokenAddress: wbtc,
        }),
        withdrawKey
      )
    ).toEqual({ amount: "0", selectedTokenAddress: wbtc });
  });

  it("belongs to the wallet's owner, and their workflow spends it", () => {
    const intent = changedRepayIntent(null, repayKey, {
      type: "amount/set",
      amount: "25",
    });

    expect(intentKeptFor(intent, owner)).toBe(intent);
    expect(intentKeptFor(intent, otherOwner)).toBeNull();
    expect(intentKeptFor(intent, null)).toBeNull();
    expect(intentAfterWorkflowStart(intent, otherOwner)).toBe(intent);
    expect(intentAfterWorkflowStart(intent, owner)).toBeNull();
  });
});
