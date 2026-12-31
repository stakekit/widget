import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { Query } from "effect/ui";

import { queryCacheLayer } from "../../src/queries/conventions.ts";
import { advance } from "../support/queries.ts";

describe("queryCacheLayer", () => {
  it.effect(
    "keeps an entry nothing watches for five minutes, then reads it again",
    () => {
      let reads = 0;
      class Count extends Query.Service<Count>()("test/Count", {
        success: Schema.Number,
        staleTime: "Infinity",
      }) {
        static readonly layer = this.toLayer(() => Effect.sync(() => ++reads));
      }
      return Effect.gen(function* () {
        expect(yield* Count.get({})).toBe(1);
        yield* advance("4 minutes");
        expect(yield* Count.get({})).toBe(1);

        yield* advance("5 minutes");
        expect(yield* Count.get({})).toBe(2);
      }).pipe(Effect.provide(Layer.merge(Count.layer, queryCacheLayer)));
    }
  );
});
