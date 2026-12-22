import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { EarnPosition } from "../../../../src/domain/earn/balance.ts";
import { toPositionsData } from "../../../../src/domain/portfolio/positions.ts";
import {
  toPositionItems,
  toPositionTotalDisplay,
} from "../../../../src/features/portfolio/model/positions.ts";
import { yieldActionSupport } from "../../../../src/services/wallet/yield-action-support.ts";
import {
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";

const { id, token } = yieldApiYieldFixture();
const usdc = { ...token, symbol: "USDC" };
const foo = { ...token, symbol: "FOO" };

/** The total of a position holding `balances`, as its row shows it. */
const displayOf = (
  ...balances: ReadonlyArray<Parameters<typeof yieldBalanceFixture>[0]>
) => {
  const [item] = toPositionItems(
    toPositionsData([
      Schema.decodeSync(EarnPosition)({
        yieldId: id,
        balances: balances.map(yieldBalanceFixture),
      }),
    ]),
    false,
    yieldActionSupport({ connector: null })
  );
  const { amounts, amountUsd } = toPositionTotalDisplay(item!);
  return {
    amounts: amounts.map(
      (sum) => `${sum.amount.toFixed()} ${sum.token.symbol}`
    ),
    amountUsd: amountUsd?.toFixed() ?? null,
  };
};

describe("Manage row total", () => {
  it("shows one token's amount beside its USD value", () => {
    expect(displayOf({ amount: "4", amountUsd: "8", token: usdc })).toEqual({
      amounts: ["4 USDC"],
      amountUsd: "8",
    });
  });

  it("shows every amount beside the USD value of those priced when a token has no price", () => {
    expect(
      displayOf(
        { amount: "5", amountUsd: "5", token: usdc },
        { amount: "1000", amountUsd: "0.000000", token: foo }
      )
    ).toEqual({ amounts: ["5 USDC", "1000 FOO"], amountUsd: "5" });
  });

  it("does so too when only one balance of a token has no price", () => {
    expect(
      displayOf(
        { amount: "5", amountUsd: "5", token: usdc },
        { amount: "3", amountUsd: null, token: usdc, type: "locked" },
        { amount: "10", amountUsd: "20", token: foo, type: "claimable" }
      )
    ).toEqual({ amounts: ["8 USDC", "10 FOO"], amountUsd: "25" });
  });

  it("shows several tokens as their USD total only when one balance is too little to value", () => {
    expect(
      displayOf(
        { amount: "5", amountUsd: "5", token: usdc },
        { amount: "0.000001", amountUsd: "0.000000", token: usdc },
        { amount: "10", amountUsd: "20", token: foo, type: "claimable" }
      )
    ).toEqual({ amounts: [], amountUsd: "25" });
  });

  it("shows no USD value when unpriced", () => {
    expect(displayOf({ amount: "4", amountUsd: null, token: foo })).toEqual({
      amounts: ["4 FOO"],
      amountUsd: null,
    });
  });
});
