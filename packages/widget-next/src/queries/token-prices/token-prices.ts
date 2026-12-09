import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import {
  PriceRequest,
  PriceResponse,
  Prices,
} from "#legacy/domain/finance/prices.ts";
import { tokenString } from "#legacy/domain/token/token.ts";
import { LegacyResourceSource } from "#legacy/services/api/resource-sources.ts";

import { ApiInputReadError } from "../conventions.ts";

const PriceRequestArgs = Schema.toType(PriceRequest);

/**
 * A prices request as query args, normalized so requests for the same
 * tokens in any order, repeated or not, share one entry.
 */
export const tokenPricesArgs = (request: PriceRequest): PriceRequest => {
  const byIdentity = new Map(
    request.tokenList.map((token) => [tokenString(token), token])
  );
  return {
    currency: request.currency,
    tokenList: [...byIdentity.entries()]
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([, token]) => token),
  };
};

/** The prices of some tokens in a currency; none without tokens. */
export class TokenPrices extends Query.Service<TokenPrices>()(
  "@stakekit/widget-next/queries/TokenPrices",
  {
    args: PriceRequestArgs,
    success: Schema.toType(PriceResponse),
    error: ApiInputReadError,
    staleTime: "2 minutes",
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const source = yield* LegacyResourceSource;
      return (request) =>
        request.tokenList.length === 0
          ? Effect.succeed(new Prices(new Map()))
          : source.getPrices(request);
    })
  );
}
