import type BigNumber from "bignumber.js";
import { Schema, SchemaGetter, SchemaTransformation } from "effect";

import * as LegacyApi from "../../generated/api/legacy-schema.ts";
import { TolerantRecord } from "../decoding/response-schema.ts";
import { Token } from "../token/token.ts";
import { Decimal, ExactDecimal } from "./scalars.ts";

const PriceToken = LegacyApi.TokenDto.pipe(Schema.decodeTo(Token));

const PriceRequestModel = Schema.Struct({
  currency: Schema.String,
  tokenList: Schema.Array(PriceToken),
});
export const PriceRequest = LegacyApi.PriceRequestDto.pipe(
  Schema.decodeTo(PriceRequestModel)
);
export type PriceRequest = typeof PriceRequest.Type;

type Price = {
  readonly price: BigNumber | undefined;
  readonly price24H: BigNumber | undefined;
};

export class Prices {
  constructor(public readonly value: Map<string, Price>) {}

  getByToken(token: Pick<Token, "network" | "address">) {
    const priceKey = `${token.network}-${token.address?.toLowerCase() ?? ""}`;
    const price = this.value.get(priceKey);

    return (
      price ??
      // Some legacy price responses serialize native tokens as `undefined`
      // instead of the normal empty-address suffix.
      (token.address === undefined
        ? this.value.get(`${token.network}-undefined`)
        : undefined) ??
      null
    );
  }
}

const PriceEntry = Schema.Struct({
  price: Schema.optionalKey(ExactDecimal),
  price_24_h: Schema.optionalKey(ExactDecimal),
});

const PriceEntries = TolerantRecord(Schema.NonEmptyString, PriceEntry, {
  operation: "token-prices",
});

const PriceJson = Schema.Struct({
  price: Schema.optionalKey(Decimal),
  price24H: Schema.optionalKey(Decimal),
});

/**
 * `Prices` as a Schema. Its JSON form is a record of each price key's
 * prices, so a decoded value, as query results hold, still serializes:
 * Effect UI's DevTools encode query results and messages to JSON.
 */
const PricesSchema = Schema.instanceOf(Prices, {
  expected: "Prices",
  toCodecJson: () =>
    Schema.link<Prices>()(Schema.Record(Schema.String, PriceJson), {
      decode: SchemaGetter.transform(
        (entries) =>
          new Prices(
            new Map(
              Object.entries(entries).map(([key, value]) => [
                key,
                { price: value.price, price24H: value.price24H },
              ])
            )
          )
      ),
      encode: SchemaGetter.transform((prices) =>
        Object.fromEntries(
          Array.from(prices.value, ([key, { price, price24H }]) => [
            key,
            {
              ...(price === undefined ? {} : { price }),
              ...(price24H === undefined ? {} : { price24H }),
            },
          ])
        )
      ),
    }),
});

export const PriceResponse = PriceEntries.pipe(
  Schema.decodeTo(
    PricesSchema,
    SchemaTransformation.transform({
      decode: (entries): Prices =>
        new Prices(
          new Map(
            Object.entries(entries).map(([key, value]) => [
              key,
              {
                price: value.price,
                price24H: value.price_24_h,
              },
            ])
          )
        ),
      encode: (
        prices: Prices
      ): Readonly<
        Record<
          string,
          { readonly price?: BigNumber; readonly price_24_h?: BigNumber }
        >
      > =>
        Object.fromEntries(
          Array.from(prices.value, ([key, value]) => [
            key,
            {
              ...(value.price === undefined ? {} : { price: value.price }),
              ...(value.price24H === undefined
                ? {}
                : { price_24_h: value.price24H }),
            },
          ])
        ),
    })
  )
);
