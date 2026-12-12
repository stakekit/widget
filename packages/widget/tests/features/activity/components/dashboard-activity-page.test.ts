import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { ActionId } from "../../../../src/domain/identity/identifiers.ts";
import { ActivityActionPage } from "../../../../src/features/activity/components/action-page.ts";
import { ActivityPage } from "../../../../src/features/activity/components/activity-page.ts";
import { DashboardActivityPage } from "../../../../src/features/activity/components/dashboard/activity-page.ts";
import { YieldFlowRoute } from "../../../../src/features/yield-transaction-flow/views.ts";
import { walletScopeFromState } from "../../../../src/services/wallet/wallet-scope-adapter.ts";
import { childOf } from "../../../support/child-locator.ts";
import { connectedWallet } from "../../../support/wallet.ts";

const owner = walletScopeFromState(connectedWallet())!;
const newest = { _tag: "yield" as const, actionId: ActionId.make("a1") };
const params = { actionId: ActionId.make("a2") };
const picked = {
  target: { _tag: "yield" as const, actionId: params.actionId },
  route: YieldFlowRoute.ActivityAction({ params }),
};
const props = { action: null, owner, trail: "tabs.activity" } as const;

const list = childOf(ActivityPage, "activity");
const detailsPanel = Locator.testId("activity-details-panel");
const executionPanel = Locator.testId("activity-execution-panel");

type ActionPageProps = Readonly<{
  props: Readonly<{ selectedByDefault: boolean; placement: string }>;
}>;

describe("Dashboard Activity split view", () => {
  it.effect("shows the list alone until its feed shows an action", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DashboardActivityPage, props);
      s.expect(list)
        .toExist()
        .expect(childOf(ActivityActionPage))
        .toBeAbsent()
        .childEmit(ActivityPage, "activity", { _tag: "Listed", newest: null })
        .expect(detailsPanel)
        .toBeAbsent();
    })
  );

  it.effect(
    "shows the newest action's details beside the list by default",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(DashboardActivityPage, props);
        s.childEmit(ActivityPage, "activity", { _tag: "Listed", newest })
          .expect(list)
          .toExist()
          .expect(detailsPanel)
          .toExist()
          .expect(childOf(ActivityActionPage, "activity:a1"))
          .toExist();
        const page = s.get(
          childOf(ActivityActionPage, "activity:a1")
        ) as unknown as ActionPageProps;
        assert.isTrue(page.props.selectedByDefault);
        assert.strictEqual(page.props.placement, "pane");
      })
  );

  it.effect("shows the action a route names instead of the newest", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DashboardActivityPage, {
        ...props,
        action: picked,
      });
      s.childEmit(ActivityPage, "activity", { _tag: "Listed", newest })
        .expect(childOf(ActivityActionPage, "activity:a2"))
        .toExist()
        .expect(childOf(ActivityActionPage, "activity:a1"))
        .toBeAbsent();
    })
  );

  it.effect(
    "keeps the action's page from its details into its Steps, in the execution panel",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(DashboardActivityPage, {
          ...props,
          action: picked,
        });
        s.childEmit(ActivityPage, "activity", { _tag: "Listed", newest })
          .expect(detailsPanel)
          .toExist()
          .props({
            ...props,
            action: {
              ...picked,
              route: YieldFlowRoute.ActivityActionSteps({ params }),
            },
          })
          .expect(executionPanel)
          .toExist()
          .expect(detailsPanel)
          .toBeAbsent()
          .expect(childOf(ActivityActionPage, "activity:a2"))
          .toExist();
      })
  );

  it.effect("keeps the continuation when a filter shows no actions", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DashboardActivityPage, {
        ...props,
        action: {
          ...picked,
          route: YieldFlowRoute.ActivityActionSteps({ params }),
        },
      });
      s.childEmit(ActivityPage, "activity", { _tag: "Listed", newest })
        .childEmit(ActivityPage, "activity", { _tag: "Listed", newest: null })
        .expect(list)
        .toExist()
        .expect(executionPanel)
        .toExist()
        .expect(childOf(ActivityActionPage, "activity:a2"))
        .toExist();
    })
  );

  it.effect("shows the list alone without a wallet", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DashboardActivityPage, {
        ...props,
        owner: null,
      });
      s.childEmit(ActivityPage, "activity", { _tag: "Listed", newest })
        .expect(list)
        .toExist()
        .expect(detailsPanel)
        .toBeAbsent();
    })
  );
});
