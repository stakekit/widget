import { assert, describe, it } from "@effect/vitest";
import { Context, Effect, Exit, Layer, Scope } from "effect";
import { type Route, Router } from "effect/ui";

import { pathInLayout } from "../../../src/layouts/layout-path.ts";
import { CompactRoute, DashboardRoute } from "../../../src/layouts/routes.ts";
import {
  HostWindow,
  WidgetHistory,
  widgetRouterLayer,
} from "../../../src/services/navigation/router.ts";

/** The Router of a Layout that mounts over `history`. */
const routerOver = (
  history: WidgetHistory["Service"],
  routes: Route.AnyUnion = CompactRoute,
  urlOf: (url: string) => string = (url) => url
) =>
  Layer.build(
    widgetRouterLayer({ routes, urlOf }).pipe(
      Layer.provide([
        Layer.succeed(HostWindow, window),
        Layer.succeed(WidgetHistory, history),
      ])
    )
  ).pipe(Effect.map((context) => Context.get(context, Router.Router)));

const historyAt = (url: string) =>
  Layer.build(WidgetHistory.layer(url)).pipe(
    Effect.map((context) => Context.get(context, WidgetHistory))
  );

const routerAt = (url: string) =>
  Effect.flatMap(historyAt(url), (history) => routerOver(history));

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

  it.effect("shows the next Layout its page, and the way back from it", () =>
    Effect.gen(function* () {
      const history = yield* historyAt("/");
      const first = yield* Scope.make();
      const compact = yield* routerOver(history).pipe(Scope.provide(first));
      yield* compact.push(CompactRoute.Positions());
      yield* compact.push(CompactRoute.Activity());
      yield* Scope.close(first, Exit.void);

      const dashboard = yield* routerOver(history, DashboardRoute);
      assert.strictEqual(dashboard.location().route._tag, "Activity");
      yield* dashboard.back;
      assert.strictEqual(dashboard.location().route._tag, "Positions");
      yield* dashboard.back;
      assert.strictEqual(dashboard.location().route._tag, "Earn");
    }).pipe(Effect.scoped)
  );

  it.effect("leaves Borrow's pages out of the Compact Layout", () =>
    Effect.gen(function* () {
      const history = yield* historyAt("/borrow");
      const first = yield* Scope.make();
      const dashboard = yield* routerOver(history, DashboardRoute).pipe(
        Scope.provide(first)
      );
      yield* dashboard.navigate("/positions/borrow/market-1");
      assert.strictEqual(dashboard.location().route._tag, "BorrowPosition");
      yield* Scope.close(first, Exit.void);

      const compact = yield* routerOver(history, CompactRoute, (url) =>
        pathInLayout("Compact", url)
      );
      assert.strictEqual(compact.location().route._tag, "Positions");
      yield* compact.back;
      assert.strictEqual(compact.location().route._tag, "Earn");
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
