import {
  Effect,
  Predicate,
  Schema,
  SchemaGetter,
  SchemaIssue,
  SchemaParser,
  Struct,
} from "effect";

import * as YieldApi from "../../generated/api/yield-schema.ts";
import {
  PartitionedArray,
  TolerantArray,
} from "../decoding/response-schema.ts";
import { ValidatorAddress, YieldId } from "../identity/identifiers.ts";
import { Token } from "../token/token.ts";
import { EarnPosition } from "./balance.ts";
import { EarnValidator } from "./validator.ts";
import { EarnYield } from "./yield-schema.ts";

export const EarnYieldBalancesResponse = EarnPosition;
export type EarnYieldBalancesResponse = EarnPosition;

const YieldIdentifier = Schema.Struct({ id: YieldId }).pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((value) => value.id),
    encode: SchemaGetter.forbidden(() => "Yield identifier is decode-only"),
  })
);

const ValidatorIdentifier = Schema.Struct({ address: ValidatorAddress }).pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((value) => value.address),
    encode: SchemaGetter.forbidden(() => "Validator identifier is decode-only"),
  })
);

const makeEarnYieldPage = (operation: string) =>
  Schema.Struct({
    // Pagination reads these to request the remaining pages.
    ...Struct.pick(YieldApi.YieldsControllerGetYields200.fields, [
      "total",
      "offset",
      "limit",
    ]),
    items: Schema.optionalKey(
      TolerantArray(EarnYield, {
        operation,
        identifier: YieldIdentifier,
      })
    ),
  });

export const EarnYieldPage = makeEarnYieldPage("earn-yield-catalog");

const EarnTokenWithAvailableYields = Schema.Struct({
  token: Token,
  availableYields: Schema.Array(YieldId),
});

const EarnTokenWithAvailableYieldItems = TolerantArray(
  EarnTokenWithAvailableYields,
  { operation: "default-token-options" }
);

export const EarnLegacyTokenOptionsResponse = EarnTokenWithAvailableYieldItems;

const EarnValidatorItems = TolerantArray(EarnValidator, {
  operation: "validators",
  identifier: ValidatorIdentifier,
});

export const EarnValidatorPage = Schema.Struct({
  ...Struct.pick(YieldApi.YieldsControllerGetYieldValidators200.fields, [
    "total",
    "offset",
    "limit",
  ]),
  items: Schema.optionalKey(EarnValidatorItems),
});

const listsBalances = (input: unknown) =>
  Predicate.hasProperty(input, "balances") &&
  Array.isArray(input.balances) &&
  input.balances.length > 0;

/**
 * A wallet's position in one yield. One that lists balances but none the
 * widget can read is rejected: without them it would read as a zero balance.
 */
const ListedPosition = Schema.Unknown.pipe(
  Schema.decodeTo(Schema.toType(EarnPosition), {
    decode: SchemaGetter.transformEffect((input, options) =>
      SchemaParser.decodeUnknownEffect(EarnPosition)(input, options).pipe(
        Effect.flatMap((position) =>
          position.balances.length === 0 && listsBalances(input)
            ? Effect.fail(
                new SchemaIssue.InvalidValue(
                  { message: "none of the position's balances can be read" },
                  input,
                  options
                )
              )
            : Effect.succeed(position)
        )
      )
    ),
    encode: SchemaGetter.forbidden(() => "Decoded positions are decode-only"),
  })
);

const PositionYieldIdentifier = Schema.Struct({ yieldId: YieldId }).pipe(
  Schema.decodeTo(Schema.toType(YieldId), {
    decode: SchemaGetter.transform((value) => value.yieldId),
    encode: SchemaGetter.forbidden(() => "Yield identifier is decode-only"),
  })
);

/**
 * A wallet's positions, and the Unchecked Yields: those whose balance the API
 * couldn't read, or whose position the widget can't. The API scans every
 * enabled yield of the network, so the wallet may never have held one.
 */
export const EarnPositionsResponse = Schema.Struct({
  items: PartitionedArray(ListedPosition, {
    operation: "positions-data",
    identifier: PositionYieldIdentifier,
    rejected: PositionYieldIdentifier,
  }),
  errors: TolerantArray(PositionYieldIdentifier, {
    operation: "positions-errors",
  }),
}).pipe(
  Schema.decodeTo(
    Schema.Struct({
      items: Schema.Array(Schema.toType(EarnPosition)),
      uncheckedYieldIds: Schema.Array(YieldId),
    }),
    {
      decode: SchemaGetter.transform(
        ({ items: { items, rejected }, errors }) => {
          const read = new Set(items.map(({ yieldId }) => yieldId));
          return {
            items,
            uncheckedYieldIds: [...new Set([...errors, ...rejected])].filter(
              (yieldId) => !read.has(yieldId)
            ),
          };
        }
      ),
      encode: SchemaGetter.forbidden(() => "Decoded positions are decode-only"),
    }
  )
);
