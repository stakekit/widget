import { expect, it } from "@effect/vitest";
import { Effect, Result } from "effect";

import { cachedSuccess } from "../../../src/shared/effect/cached-success.ts";

it.effect("runs again after a failure, and keeps the first success", () =>
  Effect.gen(function* () {
    let runs = 0;
    const load = yield* cachedSuccess(
      Effect.suspend(() => {
        runs += 1;
        return runs === 1 ? Effect.fail("offline") : Effect.succeed(runs);
      })
    );

    expect(yield* Effect.result(load)).toEqual(Result.fail("offline"));
    expect(yield* load).toBe(2);
    expect(yield* load).toBe(2);
  })
);
