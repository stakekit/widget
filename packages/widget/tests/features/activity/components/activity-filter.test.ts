import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { ExternalRequest } from "../../../../src/domain/earn/external-request.ts";
import { ActivityFilterKey } from "../../../../src/features/activity/components/activity-filter-key.ts";
import { ActivityFilter } from "../../../../src/features/activity/components/activity-filter.ts";
import { ExternalRequestsBanner } from "../../../../src/features/activity/components/external-requests-banner.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { YieldFlowRoute } from "../../../../src/features/yield-transaction-flow/views.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../../fixtures/index.ts";
import { testRouterLayer } from "../../../support/router.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { trackingInstanceShare } from "../fixtures.ts";

const pendingActivity = YieldFlowRoute.Activity({
  search: { filter: "pending" },
});
const view = HtmlLocator.role("button", { name: "View" });

describe("Activity filter", () => {
  /** A page that may keep the user, as Steps does, beside the filter shown. */
  const Page = Html.component({
    name: "Page",
    model: Schema.Struct({ held: Schema.Boolean }),
    message: UiSchema.TaggedEnum({ PressedView: {}, PressedRelease: {} }),
    reads: { filter: ActivityFilterKey },
  }).make({
    init: () => ({ held: true }),
    update: {
      PressedView: ($) =>
        $.run(
          Router.push(YieldFlowRoute, pendingActivity).pipe(Command.asNoop)
        ),
      PressedRelease: ($) => $.set({ held: false }),
    },
    subscriptions: ({ model }) => [model.held && Router.blocked("steps")],
    view: (h) =>
      h.div.children(
        h.p.attr("data-testid", "filter").children(h.reads.filter),
        h.button.on("click", { _tag: "PressedView" }).children("View"),
        h.button.on("click", { _tag: "PressedRelease" }).children("Release")
      ),
  });

  it.effect("takes the route's filter only once the user left for it", () => {
    const history = Router.memoryHistory("/steps");
    return Effect.gen(function* () {
      const play = yield* HtmlPlay.make(
        Component.provide(Page, [ActivityFilter]),
        {}
      );
      const filter = Locator.testId("filter");
      yield* play.click(view);
      yield* TestHost.settle;
      yield* play.expect(filter).toHaveText("all");

      yield* play.click(HtmlLocator.role("button", { name: "Release" }));
      yield* play.click(view);
      yield* play.expect(filter).toHaveText("pending");
      // The route drops it, so Back doesn't ask for it again.
      yield* TestHost.settle;
      assert.deepStrictEqual(history.entries(), ["/steps", "/activity"]);
    }).pipe(
      Effect.provide(
        testRouterLayer({ routes: YieldFlowRoute, history }).pipe(
          Layer.provideMerge(TestHost.layer())
        )
      ),
      Effect.scoped
    );
  });
});

describe("External Requests banner", () => {
  it.effect("asks for the Pending filter with its navigation", () =>
    Effect.gen(function* () {
      const wallet = connectedWallet();
      const s = yield* HtmlScene.make(ExternalRequestsBanner, {
        onActivity: false,
      });
      s.shared(WidgetInstanceKey, yield* trackingInstanceShare(wallet.address))
        .shared(WalletKey, walletShare(wallet))
        .shared(ActivityFilterKey, "all")
        .given(() => ({ now: DateTime.makeUnsafe("2026-01-01T11:00:00Z") }))
        .loaded("external", {
          actions: [
            yieldApiActionFixture({
              address: wallet.address,
              status: "WAITING_FOR_NEXT",
              transactions: [
                yieldApiTransactionFixture({
                  id: "held",
                  status: "WAITING_FOR_SIGNATURE",
                  external: ExternalRequest.cases.Pending.make({
                    id: "workspace:held",
                  }),
                }),
              ],
            }),
          ],
          progress: new Map(),
        })
        .click(view)
        .expectExact(Router.Push);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: pendingActivity,
      });
      s.resolve(Router.Push, "navigated");
    })
  );
});
