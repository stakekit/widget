import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer } from "effect";

import { type PriceRequest, Prices } from "#legacy/domain/finance/prices.ts";
import type { LegacyResourceSource } from "#legacy/services/api/resource-sources.ts";

import {
  TokenPrices,
  tokenPricesArgs,
} from "../../../src/queries/token-prices/token-prices.ts";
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
