/**
 * Presenting a query's failure in the rich-error modal (spec §4), which a
 * component opts into per query. A failure with nothing to show interrupts
 * the user with a way to load it again; a failed refetch under a shown value
 * stays silent, and so does a failure the query is still retrying.
 *
 * A component opts in with three pieces:
 *
 * ```ts
 * class PresentDirectoryError extends Command.Service<PresentDirectoryError>()(
 *   "…/PresentDirectoryError",
 *   { args: richErrorArgs(YieldDirectory) }
 * ) {
 *   static readonly layer = this.toLayer(presentRichError(YieldDirectory));
 * }
 *
 * // queries:
 * directory: {
 *   query: YieldDirectory,
 *   args: …,
 *   onChange: onRichError((error) => Message.FailedDirectory({ error })),
 * },
 *
 * // update:
 * FailedDirectory: ($, { error }) =>
 *   $.run(PresentDirectoryError.make({ error, args: … }).pipe(Command.asNoop)),
 * ```
 */
import { Cause, Effect, Option, Schema } from "effect";
import type { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { ApiRequestError } from "#legacy/services/api/resource-sources.ts";

import { RichErrorService } from "../services/errors/rich-error-service.ts";

const isApiRequestError = Schema.is(ApiRequestError);

/**
 * The request failure to present from a query's result: a settled failure
 * with no previous value, whose request failed with copy for the user.
 */
export const presentableFailure = <A, E>(
  result: AsyncResult.AsyncResult<A, E>
): ApiRequestError | undefined => {
  if (
    result._tag !== "Failure" ||
    result.waiting ||
    Option.isSome(result.previousSuccess)
  ) {
    return undefined;
  }
  return Cause.findErrorOption(result.cause).pipe(
    Option.filter(isApiRequestError),
    Option.filter((error) => error.richError !== null),
    Option.getOrUndefined
  );
};

/**
 * A query entry's `onChange`: the message that presents a failure with
 * nothing to show, and no message for any other result.
 */
export const onRichError =
  <Message>(toMessage: (error: ApiRequestError) => Message) =>
  <A, E>(result: AsyncResult.AsyncResult<A, E>): Message | undefined => {
    const error = presentableFailure(result);
    return error === undefined ? undefined : toMessage(error);
  };

/** The args of a component's PresentRichError Command for `query`. */
export const richErrorArgs = <QueryArgs extends Schema.Top>(query: {
  readonly args: QueryArgs;
}) => ({ error: ApiRequestError, args: query.args });

/**
 * The body of a component's PresentRichError Command: presents the error,
 * with a retry that refreshes the query's entry for `args` in the cache the
 * Command's Layer is built under, the Widget Instance's.
 */
export const presentRichError = <QueryArgs>(query: {
  readonly invalidate: (
    args: QueryArgs
  ) => Effect.Effect<void, never, Query.Cache>;
}) =>
  Effect.gen(function* () {
    const richErrors = yield* RichErrorService;
    // The Widget Instance's query cache, where the retry refreshes the entry.
    const cache = yield* Effect.context<Query.Cache>();
    return ({
      error,
      args,
    }: {
      readonly error: ApiRequestError;
      readonly args: QueryArgs;
    }) =>
      richErrors.present(
        error,
        query.invalidate(args).pipe(Effect.provide(cache))
      );
  });
