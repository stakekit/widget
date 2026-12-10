import {
  Effect,
  Schema,
  SchemaGetter,
  SchemaParser,
  type SchemaAST,
} from "effect";
import { Query } from "effect/ui";

import {
  PriceRequest,
  PriceResponse,
  Prices,
} from "#legacy/domain/finance/prices.ts";
import { tokenString } from "#legacy/domain/token/token.ts";
import { LegacyResourceSource } from "#legacy/services/api/resource-sources.ts";

import { ApiInputReadError } from "../conventions.ts";

/** A prices request as the JSON its args key holds. */
const PriceRequestJson = Schema.fromJsonString(
  Schema.toCodecJson(Schema.toType(PriceRequest))
);
const encodeRequestJson = Schema.encodeSync(PriceRequestJson);
const requestJson = new WeakMap<PriceRequest, string>();

/**
 * A prices request as query args, keyed by its JSON, which each request
 * encodes once: a page that asks for the same request render after render,
 * such as Earn's 500 balances while an amount is typed, keys it once rather
 * than walking every token again.
 */
const PriceRequestArgs = Schema.declare(
  (input): input is PriceRequest =>
    typeof input === "object" &&
    input !== null &&
    "currency" in input &&
    "tokenList" in input &&
    Array.isArray(input.tokenList),
  {
    expected: "a prices request",
    toCodecJson: () =>
      Schema.link<PriceRequest>()(Schema.String, {
        decode: SchemaGetter.transformEffect(
          (json: string, options: SchemaAST.ParseOptions) =>
            SchemaParser.decodeUnknownEffect(PriceRequestJson)(json, options)
        ),
        encode: SchemaGetter.transform((request: PriceRequest) => {
          const found = requestJson.get(request);
          if (found !== undefined) return found;
          const json = encodeRequestJson(request);
          requestJson.set(request, json);
          return json;
        }),
      }),
  }
);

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
