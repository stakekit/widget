import { layer } from "@effect/vitest";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, Story, TestHost } from "effect/ui/testing";

import {
  CompactLayout,
  CompactLayoutNoDeps,
  DashboardLayout,
} from "../../src/layouts/layouts.ts";
import { CompactRoute } from "../../src/layouts/routes.ts";
import { HostWindow } from "../../src/services/navigation/router.ts";

const page = Locator.attr("data-page");

const frame = {
  revealOnMount: false,
  poweredByLabel: "Powered by",
  brandName: "StakeKit",
};

describe("CompactLayout", () => {
  it.effect("starts at its initial route and follows the Router", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CompactLayoutNoDeps, {
        initialPath: "/activity/action-1",
        ...frame,
      });
      assert.strictEqual(s.model.route._tag, "ActivityAction");

      s.send({ _tag: "ChangedRoute", route: CompactRoute.Positions() });
      assert.strictEqual(s.model.route._tag, "Positions");
      assert.deepStrictEqual(s.subscriptions.length, 1);
    })
  );
});

layer(
  Layer.succeed(HostWindow, window).pipe(Layer.provideMerge(TestHost.layer())),
  { buildPerTest: true }
)("Layouts with their Routers", (it) => {
  it.effect("shows the page of the Compact Layout's first route", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(CompactLayout, {
        initialPath: "/review",
        ...frame,
      });
      yield* play.expect(page).toHaveAttribute("data-page", "flow:Earn");
    })
  );

  it.effect("mounts Borrow only in the Dashboard Layout", () =>
    Effect.gen(function* () {
      const dashboard = yield* HtmlPlay.make(DashboardLayout, {
        initialPath: "/borrow",
        ...frame,
      });
      yield* dashboard.expect(page).toHaveAttribute("data-page", "borrow");
    })
  );

  it.effect("sends the Compact Layout from Borrow to Earn", () =>
    Effect.gen(function* () {
      const compact = yield* HtmlPlay.make(CompactLayout, {
        initialPath: "/borrow",
        ...frame,
      });
      yield* compact.expect(page).toHaveAttribute("data-page", "tabs");
    })
  );
});
