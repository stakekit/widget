import { assert, describe, it } from "@effect/vitest";
import { Context, Effect, Exit, Layer, Scope } from "effect";
import { Router } from "effect/ui";

import { CompactRoute } from "../../../src/layouts/routes.ts";
import {
  HostWindow,
  widgetRouterLayer,
} from "../../../src/services/navigation/router.ts";

const routerAt = (url: string) =>
  Layer.build(
    widgetRouterLayer({ routes: CompactRoute, url }).pipe(
      Layer.provide(Layer.succeed(HostWindow, window))
    )
  ).pipe(Effect.map((context) => Context.get(context, Router.Router)));

/** Whether leaving the document would ask first. */
const unloadAsks = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("A Layout's Router", () => {
  it.effect("starts at the first route and navigates in memory only", () =>
    Effect.gen(function* () {
      const href = window.location.href;
      const router = yield* routerAt(CompactRoute.Positions.href());
      assert.strictEqual(router.location().route._tag, "Positions");

      yield* router.push(CompactRoute.EarnReview());
      assert.strictEqual(router.location().route._tag, "EarnReview");
      yield* router.replace(CompactRoute.EarnComplete());
      assert.strictEqual(router.location().route._tag, "EarnComplete");
      yield* router.back;
      assert.strictEqual(router.location().route._tag, "Positions");

      // The page's own URL never changes.
      assert.strictEqual(window.location.href, href);
    }).pipe(Effect.scoped)
  );

  it.effect("starts fresh for each Widget Instance", () =>
    Effect.gen(function* () {
      const first = yield* routerAt("/");
      yield* first.push(CompactRoute.Activity());
      const second = yield* routerAt("/");
      assert.strictEqual(first.location().route._tag, "Activity");
      assert.strictEqual(second.location().route._tag, "Earn");
    }).pipe(Effect.scoped)
  );

  it.effect("asks before the document unloads while a block is held", () =>
    Effect.gen(function* () {
      const router = yield* routerAt("/");
      const block = yield* Scope.make();
      yield* router.block("leave-confirmation").pipe(Scope.provide(block));
      assert.isTrue(unloadAsks());

      yield* Scope.close(block, Exit.void);
      assert.isFalse(unloadAsks());
    }).pipe(Effect.scoped)
  );

  it.effect("stops asking once the Widget Instance closes", () =>
    Effect.gen(function* () {
      const instance = yield* Scope.make();
      const router = yield* routerAt("/").pipe(Scope.provide(instance));
      yield* router.block("leave-confirmation").pipe(Scope.provide(instance));
      assert.isTrue(unloadAsks());

      yield* Scope.close(instance, Exit.void);
      assert.isFalse(unloadAsks());
    })
  );
});
