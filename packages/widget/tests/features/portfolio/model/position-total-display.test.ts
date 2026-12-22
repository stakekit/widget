import { describe, expect, it } from "vitest";

import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { toPositionTotalDisplay } from "../../../../src/features/portfolio/model/positions.ts";
import { yieldApiYieldFixture } from "../../../fixtures/index.ts";

const token = yieldApiYieldFixture().token;
const sum = (amount: string, amountUsd: string, symbol: string) => ({
  amount: exactDecimal(amount),
  amountUsd: exactDecimal(amountUsd),
  token: { ...token, symbol },
});

describe("Manage row total", () => {
  it("shows one sum in its token beside its USD value", () => {
    const display = toPositionTotalDisplay([sum("4", "8", "USDC")]);

    expect(display.amounts[0]?.amount.toFixed()).toBe("4");
    expect(display.amounts[0]?.token.symbol).toBe("USDC");
    expect(display.amountUsd?.toFixed()).toBe("8");
  });

  it("shows several priced sums as their USD total only", () => {
    const display = toPositionTotalDisplay([
      sum("5", "5", "USDC"),
      sum("1000", "20", "FOO"),
    ]);

    expect(display.amounts).toEqual([]);
    expect(display.amountUsd?.toFixed()).toBe("25");
  });

  it("shows each sum beside the USD value of those priced when one has no price", () => {
    const display = toPositionTotalDisplay([
      sum("5", "5", "USDC"),
      sum("1000", "0", "FOO"),
    ]);

    expect(display.amounts.map(({ token: { symbol } }) => symbol)).toEqual([
      "USDC",
      "FOO",
    ]);
    expect(display.amountUsd?.toFixed()).toBe("5");
  });

  it("shows no USD value when unpriced", () => {
    expect(toPositionTotalDisplay([sum("4", "0", "FOO")]).amountUsd).toBeNull();
    expect(toPositionTotalDisplay([])).toEqual({
      amounts: [],
      amountUsd: null,
    });
  });
});
