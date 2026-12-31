import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer } from "effect";

import {
  type PriceRequest,
  Prices,
} from "../../../src/domain/finance/prices.ts";
import { TokenAddress } from "../../../src/domain/identity/identifiers.ts";
import {
  priceRequestKeys,
  TokenPrices,
  tokenPricesArgs,
} from "../../../src/queries/token-prices/token-prices.ts";
import type { LegacyResourceSource } from "../../../src/services/api/resource-sources.ts";
import { yieldApiYieldFixture } from "../../fixtures/index.ts";
import {
  advance,
  legacyResourceSourceLayer,
  queryTestLayer,
} from "../../support/queries.ts";

const token = yieldApiYieldFixture().token;
const otherToken = { ...token, network: "base" as const };

const providePrices = (
  getPrices: LegacyResourceSource["Service"]["getPrices"]
) =>
  Effect.provide(
    queryTestLayer(
      TokenPrices.layer.pipe(
        Layer.provide(legacyResourceSourceLayer({ getPrices }))
      )
    )
  );

describe("TokenPrices", () => {
  it.effect(
    "shares equivalent price requests, asking for their tokens in a fixed order",
    () => {
      const getPrices = vi.fn((_request: PriceRequest) =>
        Effect.succeed(new Prices(new Map()))
      );
      return Effect.gen(function* () {
        const first = tokenPricesArgs({
          currency: "USD",
          tokenList: [token, otherToken, token],
        });

        yield* TokenPrices.get(first);
        yield* TokenPrices.get(
          tokenPricesArgs({ currency: "USD", tokenList: [otherToken, token] })
        );

        expect(getPrices).toHaveBeenCalledOnce();
        expect(getPrices.mock.calls[0]?.[0].tokenList).toEqual(first.tokenList);
      }).pipe(providePrices(getPrices));
    }
  );

  it.effect("returns empty prices without asking the API", () => {
    const getPrices = vi.fn(() => Effect.die("unused"));
    return Effect.gen(function* () {
      const prices = yield* TokenPrices.get(
        tokenPricesArgs({ currency: "USD", tokenList: [] })
      );

      expect(prices.value.size).toBe(0);
      expect(getPrices).not.toHaveBeenCalled();
    }).pipe(providePrices(getPrices));
  });

  it.effect("asks again once the prices are two minutes old", () => {
    const getPrices = vi.fn((_request: PriceRequest) =>
      Effect.succeed(new Prices(new Map()))
    );
    return Effect.gen(function* () {
      const args = tokenPricesArgs({ currency: "USD", tokenList: [token] });
      yield* TokenPrices.get(args);
      yield* advance("119 seconds");
      yield* TokenPrices.get(args);
      expect(getPrices).toHaveBeenCalledTimes(1);

      yield* advance("1 second");
      yield* TokenPrices.get(args);
      expect(getPrices).toHaveBeenCalledTimes(2);
    }).pipe(providePrices(getPrices));
  });
});

describe("priceRequestKeys", () => {
  const request = (...tokens: ReadonlyArray<typeof token>) =>
    tokenPricesArgs({ currency: "USD", tokenList: tokens });

  it("keys equivalent requests by one short digest", () => {
    const keys = priceRequestKeys({ capacity: 8 });
    const many = Array.from({ length: 500 }, (_, i) => ({
      ...token,
      address: TokenAddress.make(`0x${i.toString(16).padStart(40, "0")}`),
    }));

    const key = keys.encode(request(...many));

    expect(key.length).toBeLessThan(40);
    expect(keys.encode(request(...many))).toBe(key);
    expect(keys.encode(request(token))).not.toBe(key);
  });

  it("keys a request whose digest another request holds by its JSON", () => {
    // Every request of one token gets the same digest; the check hash, here
    // the JSON's length, tells them apart.
    const keys = priceRequestKeys({
      capacity: 8,
      hash: (text, seed) => (seed === 0 ? 1 : text.length),
    });
    const first = request(token);
    const second = request({ ...token, symbol: `${token.symbol}-other` });

    const firstKey = keys.encode(first);
    const secondKey = keys.encode(second);

    expect(secondKey).not.toBe(firstKey);
    expect(keys.decode(firstKey)).toBe(first);
    expect(JSON.parse(secondKey)).toMatchObject({ currency: "USD" });
    expect(keys.decode(secondKey)).toBeUndefined();
  });

  it("keys requests past its capacity by their JSON", () => {
    const keys = priceRequestKeys({ capacity: 1 });
    const first = request(token);

    const firstKey = keys.encode(first);
    const secondKey = keys.encode(request(otherToken));

    expect(keys.decode(firstKey)).toBe(first);
    expect(JSON.parse(secondKey)).toMatchObject({ currency: "USD" });
  });

  it("decodes no request from a digest it never gave", () => {
    const keys = priceRequestKeys({ capacity: 8 });
    keys.encode(request(token));

    expect(keys.decode("USD:1:unknown")).toBeUndefined();
  });
});
