import { Cause, Effect } from "effect";
import { HttpResponse, http } from "msw";

import { expect, it } from "./test-extend.ts";

const fixtureUrl = "https://fixture.test/effect-vitest";

/** The page's answer for the fixture URL. */
const fixtureResponse = Effect.promise(() => fetch(fixtureUrl));

it.effect.skipIf(false)(
  "preserves the fixture through test modifiers",
  ({ worker }) =>
    Effect.sync(() => {
      expect(worker).toBeDefined();
    })
);

it.effect.fails(
  "cleans up fixtures after an expected Effect failure",
  ({ worker }) =>
    Effect.sync(() => {
      worker.use(
        http.get(fixtureUrl, () => HttpResponse.text("expected failure"))
      );
    }).pipe(
      Effect.andThen(Effect.fail(new Cause.UnknownError("expected failure")))
    )
);

it.effect("resets MSW handlers after each Effect test", () =>
  Effect.gen(function* () {
    // The mocks' catch-all answers a request no handler matches.
    expect((yield* fixtureResponse).status).toBe(500);
  })
);

it.effect("answers from a handler the test adds", ({ worker }) =>
  Effect.gen(function* () {
    worker.use(http.get(fixtureUrl, () => HttpResponse.text("mocked")));
    const response = yield* fixtureResponse;
    expect(yield* Effect.promise(() => response.text())).toBe("mocked");
  })
);
