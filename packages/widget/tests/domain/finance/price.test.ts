import BigNumber from "bignumber.js";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { getTokenPriceInUSD } from "../../../src/domain/finance/price.ts";
import { PriceResponse } from "../../../src/domain/finance/prices.ts";

describe("token USD prices", () => {
  it("values a native-token amount from the API price key", () => {
    const token = { network: "ethereum" } as const;
    const prices = Schema.decodeSync(PriceResponse)({
      "ethereum-undefined": { price: 1619.22, price_24_h: 0 },
    });

    const amountInUsd = getTokenPriceInUSD({
      amount: new BigNumber("0.0012"),
      prices,
      token,
    });

    expect(amountInUsd?.toFixed()).toBe("1.943064");
  });

  it.each([
    { name: "no price", response: {} },
    { name: "an empty price", response: { "ethereum-": {} } },
    // The API prices tokens it does not support at zero.
    { name: "a zero price", response: { "ethereum-": { price: 0 } } },
  ])("values nothing for $name", ({ response }) => {
    expect(
      getTokenPriceInUSD({
        amount: new BigNumber("100"),
        prices: Schema.decodeSync(PriceResponse)(response),
        token: { network: "ethereum" },
      })
    ).toBeNull();
  });
});
