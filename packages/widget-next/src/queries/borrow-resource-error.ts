/**
 * How a Borrow read ends when Borrow is off or unconfigured. Borrow turned
 * off in the Widget Configuration has nothing to show: the read succeeds
 * with nothing. A Borrow API with no URL configured fails the read, like an
 * API that never answered, so a component shows it as a failure.
 */
import { Effect, Schema } from "effect";

import type { BorrowFeatureDisabled } from "#legacy/domain/borrow/availability.ts";
import {
  ApiRequestError,
  type MissingBorrowApiConfig as UnconfiguredBorrowApi,
  ResponseDecodeError,
} from "#legacy/services/api/resource-sources.ts";

import type { ApiReadError } from "./conventions.ts";

/** The Borrow API has no URL in the Widget Configuration. */
export class MissingBorrowApiConfig extends Schema.TaggedError<MissingBorrowApiConfig>()(
  "MissingBorrowApiConfig",
  { message: Schema.String }
) {}

/** How a Borrow read fails: an API read's failure, or no Borrow API. */
export const BorrowReadError = Schema.Union([
  ApiRequestError,
  ResponseDecodeError,
  MissingBorrowApiConfig,
]);
export type BorrowReadError = typeof BorrowReadError.Type;

/**
 * A Borrow source read as a query fetcher: `whenDisabled` when Borrow is
 * off, `MissingBorrowApiConfig` when it has no API.
 */
export const borrowRead =
  <B>(whenDisabled: B) =>
  <A, R>(
    read: Effect.Effect<
      A,
      ApiReadError | BorrowFeatureDisabled | UnconfiguredBorrowApi,
      R
    >
  ): Effect.Effect<A | B, BorrowReadError, R> =>
    read.pipe(
      Effect.catchTags({
        BorrowFeatureDisabled: () => Effect.succeed(whenDisabled),
        MissingBorrowApiConfig: ({ message }) =>
          Effect.fail(new MissingBorrowApiConfig({ message })),
      })
    );
