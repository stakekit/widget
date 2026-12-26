import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Layer, Option, Schema, SubscriptionRef } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Query } from "effect/ui";
import { TestQuery } from "effect/ui/testing";

import { ApiReadError } from "../../src/queries/conventions.ts";
import {
  onRichError,
  presentableFailure,
  presentRichError,
  richErrorArgs,
} from "../../src/queries/rich-error.ts";
import {
  ApiRequestError,
  ResponseDecodeError,
} from "../../src/services/api/resource-sources.ts";
import { RichErrorService } from "../../src/services/errors/rich-error-service.ts";
import {
  flush,
  queryTestLayer,
  unreachable,
  watch,
} from "../support/queries.ts";

const rejected = (message: string) =>
  new ApiRequestError({
    cause: new Error(message),
    failure: { _tag: "ErrorStatus", body: { message }, status: 400 },
    operation: "test-read",
  });

const failed = (
  error: ApiReadError,
  options?: { readonly previous?: string; readonly waiting?: boolean }
) =>
  AsyncResult.failure<string, ApiReadError>(Cause.fail(error), {
    previousSuccess: Option.fromNullishOr(options?.previous).pipe(
      Option.map((value) => AsyncResult.success(value))
    ),
    waiting: options?.waiting ?? false,
  });

describe("presentableFailure", () => {
  it("presents a settled failure with nothing to show", () => {
    const error = rejected("Visible failure");
    expect(presentableFailure(failed(error))).toBe(error);
  });

  it("keeps a failed refetch silent while the previous value is shown", () => {
    expect(
      presentableFailure(failed(rejected("Refetch"), { previous: "loaded" }))
    ).toBeUndefined();
  });

  it("waits for a failure the query is still retrying", () => {
    expect(
      presentableFailure(failed(rejected("Retrying"), { waiting: true }))
    ).toBeUndefined();
  });

  it("presents only request failures with copy for the user", () => {
    expect(
      presentableFailure(
        failed(
          new ResponseDecodeError({
            cause: undefined,
            issue: "bad body",
            operation: "test-read",
          })
        )
      )
    ).toBeUndefined();
    expect(
      presentableFailure(
        failed(
          new ApiRequestError({
            cause: undefined,
            failure: { _tag: "InvalidRequest" },
            operation: "test-read",
          })
        )
      )
    ).toBeUndefined();
    expect(
      presentableFailure(AsyncResult.failure(Cause.die("boom")))
    ).toBeUndefined();
  });

  it("ignores results that are loading or loaded", () => {
    expect(presentableFailure(AsyncResult.initial(true))).toBeUndefined();
    expect(presentableFailure(AsyncResult.success("loaded"))).toBeUndefined();
  });
});

describe("onRichError", () => {
  it("sends the component's message only for a presentable failure", () => {
    const error = rejected("Visible failure");
    const onChange = onRichError((presented: ApiRequestError) => ({
      _tag: "FailedRead" as const,
      error: presented,
    }));

    expect(onChange(failed(error))).toEqual({ _tag: "FailedRead", error });
    expect(onChange(AsyncResult.success("loaded"))).toBeUndefined();
  });
});

class TestRead extends Query.Service<TestRead>()("test/TestRead", {
  args: { id: Schema.String },
  success: Schema.String,
  error: ApiReadError,
  staleTime: "1 minute",
}) {}

/** A component's PresentRichError Command, as the helper builds one. */
class PresentReadError extends Command.Service<PresentReadError>()(
  "test/PresentReadError",
  { args: richErrorArgs(TestRead) }
) {
  static readonly layer = this.toLayer(presentRichError(TestRead));
}

describe("PresentRichError", () => {
  it.effect(
    "presents the failure with a retry that refreshes the failed entry",
    () => {
      let attempts = 0;
      const readLayer = TestRead.toLayer(({ id }) =>
        Effect.suspend(() => {
          attempts += 1;
          return attempts === 1
            ? Effect.fail(rejected("Failure 1"))
            : Effect.succeed(`loaded ${id}`);
        })
      );
      return Effect.gen(function* () {
        const richErrors = yield* RichErrorService;
        const read = yield* watch(TestRead.changes({ id: "1" }));
        const error = presentableFailure(read.latest());
        if (error === undefined) throw new Error("Expected a failure");

        yield* PresentReadError.make({ error, args: { id: "1" } }).effect;
        expect(yield* SubscriptionRef.get(richErrors.current)).toEqual({
          message: "Failure 1",
        });

        const retry = yield* SubscriptionRef.get(richErrors.retry);
        if (retry === null) throw new Error("Expected a retry");
        yield* retry;
        yield* flush;

        expect(attempts).toBe(2);
        expect(AsyncResult.getOrThrow(read.latest())).toBe("loaded 1");
        expect(
          (yield* TestQuery.fetches).map((fetch) => fetch.trigger)
        ).toEqual(["watch", "invalidation"]);
      }).pipe(
        Effect.provide(
          PresentReadError.layer.pipe(
            Layer.provideMerge(
              Layer.mergeAll(queryTestLayer(readLayer), RichErrorService.layer)
            )
          )
        )
      );
    }
  );

  it.effect(
    "presents the widget's no-answer copy, and a failure once until it recurs",
    () =>
      Effect.gen(function* () {
        const richErrors = yield* RichErrorService;
        const present = (error: ApiRequestError) =>
          PresentReadError.make({ error, args: { id: "1" } }).effect;
        const first = unreachable("test-read");

        yield* present(first);
        expect(yield* SubscriptionRef.get(richErrors.current)).toEqual({
          message: "ApiUnreachableError",
        });

        // Dismissed, then shown again by a remount: the same failure.
        yield* richErrors.reset;
        yield* present(first);
        expect(yield* SubscriptionRef.get(richErrors.current)).toBeNull();

        // A refetch failed again: a new failure.
        yield* present(rejected("Failure 2"));
        expect(yield* SubscriptionRef.get(richErrors.current)).toEqual({
          message: "Failure 2",
        });
      }).pipe(
        Effect.provide(
          PresentReadError.layer.pipe(
            Layer.provideMerge(
              Layer.mergeAll(
                queryTestLayer(
                  TestRead.toLayer(() => Effect.succeed("loaded"))
                ),
                RichErrorService.layer
              )
            )
          )
        )
      )
  );
});
