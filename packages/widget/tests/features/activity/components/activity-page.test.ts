import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { ToggleGroup } from "effect/ui/kit";
import { Locator, Story } from "effect/ui/testing";

import { ActionId } from "../../../../src/domain/identity/identifiers.ts";
import {
  ActivityFilterKey,
  SelectedActivityFilter,
} from "../../../../src/features/activity/components/activity-filter-key.ts";
import {
  ActivityPageEvents,
  ActivityPageMessage,
  ActivityPageNoDeps,
  PrefetchFeeds,
  ReloadActivity,
} from "../../../../src/features/activity/components/activity-page.ts";
import { feedArgs } from "../../../../src/features/activity/components/activity-source.ts";
import {
  ConnectWalletState,
  WalletKey,
} from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { walletScopeFromState } from "../../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  confidentialYieldFixture,
  yieldApiActionFixture,
} from "../../../fixtures/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { unreachable } from "../../../support/queries.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { stake } from "../../yield-transaction-flow/fixtures.ts";

const wallet = connectedWallet();
const scope = walletScopeFromState(wallet)!;
const stakeFeed = feedArgs(scope, "stake", false)!;

const action = (id: string, status: "SUCCESS" | "FAILED" = "SUCCESS") =>
  yieldApiActionFixture({
    id,
    yieldId: stake.id,
    status,
    amount: "1",
    createdAt: DateTime.makeUnsafe("2026-01-01T10:00:00Z"),
  });

const page = (
  ids: ReadonlyArray<string>,
  next: "more" | null = null,
  total = ids.length
) => ({
  actions: ids.map((id) => ({ _tag: "yield" as const, action: action(id) })),
  total,
  next:
    next === null
      ? null
      : {
          yield: { buffered: [], nextOffset: ids.length, total },
          borrow: { buffered: [], nextOffset: null, total: 0 },
        },
});

const rows = Locator.testId("activity-list-item");

/** The Activity tab of a connected wallet, on the All filter. */
const activity = (filter: "all" | "stake" | "other" = "all") =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ActivityPageNoDeps, {});
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, walletShare(wallet))
      .shared(ActivityFilterKey, filter)
      .loaded("providers", new Map());
  });

describe("Activity page", () => {
  it.effect("lists the wallet's actions once their yields load", () =>
    Effect.gen(function* () {
      const s = yield* activity();
      s.loaded("allCount", 2)
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1", "a2"])])
        .expect(Locator.testId("activity-page-skeleton"))
        .toExist()
        .loaded("yields", { yieldId: stake.id }, stake)
        .expect(rows)
        .toHaveCount(2)
        .expect(Locator.text("Deposited ETH", { exact: true }))
        .toHaveCount(2);
    })
  );

  it.effect("asks to connect a wallet without one", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ActivityPageNoDeps, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare())
        .shared(ActivityFilterKey, "all")
        .keepPending("providers")
        .expect(childOf(ConnectWalletState))
        .toExist()
        .expect(Locator.testId("activity-page-skeleton"))
        .toBeAbsent();
    })
  );

  it.effect("leads to Earn when the wallet has no activity", () =>
    Effect.gen(function* () {
      const s = yield* activity();
      s.loaded("allCount", 0)
        .loaded("feed", [page([])])
        .expect(Locator.testId("activity-empty"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Start earning" }))
        .expectExact(Router.Push)
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect("loads a failed feed again", () =>
    Effect.gen(function* () {
      const s = yield* activity();
      s.loaded("allCount", 1)
        .keepPending("categoryCounts")
        .loadFailed("feed", unreachable("activity"))
        .expect(Locator.testId("activity-page-error"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(ReloadActivity);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        owner: { address: scope.address, network: scope.network },
      });
      s.resolve(ReloadActivity, Component.noop);
    })
  );

  it.effect(
    "keeps the filter with the shell, and reads each chip's feed ahead",
    () =>
      Effect.gen(function* () {
        const s = yield* activity();
        s.loaded("allCount", 2)
          .loadedMany("categoryCounts", [
            { args: stakeFeed, value: 2 },
            { args: feedArgs(scope, "defi", false)!, value: 0 },
            { args: feedArgs(scope, "rwa", false)!, value: 0 },
            { args: feedArgs(scope, "borrow", false)!, value: 0 },
          ])
          .expectExact(PrefetchFeeds)
          .resolve(PrefetchFeeds, Component.noop)
          .loaded("feed", [page(["a1", "a2"])])
          .loaded("yields", { yieldId: stake.id }, stake)
          .expect(HtmlLocator.role("button", { name: /Stake/ }))
          .toHaveAttribute("aria-pressed", "false")
          // Choosing another chip switches to it: one filter is always on.
          .childEmit(ToggleGroup, "chip-group", {
            _tag: "Toggled",
            value: ["all", "stake"],
          })
          .sent(
            ActivityFilterKey,
            SelectedActivityFilter.make({ filter: "stake" })
          );
      })
  );

  it.effect("opens an action's details", () =>
    Effect.gen(function* () {
      const s = yield* activity();
      s.loaded("allCount", 1)
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1"])])
        .loaded("yields", { yieldId: stake.id }, stake)
        .click(rows)
        .expectExact(Router.Push);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: {
          _tag: "ActivityAction",
          params: { actionId: ActionId.make("a1") },
          search: {},
        },
      });
      s.resolve(Router.Push, "navigated");
    })
  );

  it.effect("selects its newest action where it selects one by default", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ActivityPageNoDeps, {
        selectsNewest: true,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(wallet))
        .shared(ActivityFilterKey, "all")
        .loaded("providers", new Map())
        .loaded("allCount", 2)
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1", "a2"])])
        // Its rows wait on their yields: it shows none yet.
        .emitted(ActivityPageEvents.Listed({ newest: null }))
        .loaded("yields", { yieldId: stake.id }, stake)
        .expect(Locator.testId("activity-list-item-selected"))
        .toHaveCount(1)
        .expect(rows)
        .toHaveCount(1)
        .emitted(
          ActivityPageEvents.Listed({
            newest: { _tag: "yield", actionId: ActionId.make("a1") },
          })
        );
    })
  );

  it.effect("shows the action a route names selected", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ActivityPageNoDeps, {
        selected: { _tag: "yield", actionId: ActionId.make("a2") },
        selectsNewest: false,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(wallet))
        .shared(ActivityFilterKey, "all")
        .loaded("providers", new Map())
        .loaded("allCount", 2)
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1", "a2"])])
        .loaded("yields", { yieldId: stake.id }, stake)
        .expect(Locator.testId("activity-list-item-selected"))
        .toHaveCount(1)
        .expect(rows)
        .toHaveCount(1);
    })
  );
});

describe("Activity page logic", () => {
  it.effect("loads the next page only while more remain and none loads", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ActivityPageNoDeps, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(wallet))
        .shared(ActivityFilterKey, "all")
        .loaded("providers", new Map())
        .loaded("allCount", 4)
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1", "a2"], "more", 4)])
        .loaded("yields", { yieldId: stake.id }, stake)
        .send(ActivityPageMessage.PressedLoadMore())
        .loadedMore("feed", page(["a3", "a4"], null, 4));
      assert.strictEqual(s.queries.feed._tag, "Success");

      // Every row loaded: nothing more to read.
      s.send(ActivityPageMessage.PressedLoadMore()).expectNone();
    })
  );

  it.effect(
    "reads the All feed's next page for Other until it found its actions",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(ActivityPageNoDeps, {});
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, walletShare(wallet))
          .shared(ActivityFilterKey, "other")
          .loaded("providers", new Map())
          .loaded("allCount", 3)
          .loadedMany("categoryCounts", [
            { args: stakeFeed, value: 2 },
            { args: feedArgs(scope, "defi", false)!, value: 0 },
            { args: feedArgs(scope, "rwa", false)!, value: 0 },
            { args: feedArgs(scope, "borrow", false)!, value: 0 },
          ])
          .resolve(PrefetchFeeds, Component.noop)
          // The All feed's first page holds only staking actions.
          .loaded("feed", [page(["a1", "a2"], "more", 3)])
          // Other's one action is not among them, so it reads the next page.
          .loaded("yields", { yieldId: stake.id }, stake)
          .loadedMore("feed", page(["a3"], null, 3))
          .expectNone();
      })
  );

  it.effect(
    "reloads a feed while a request on its one page awaits settlement",
    () =>
      Effect.gen(function* () {
        const vault = confidentialYieldFixture();
        // A confidential deposit whose batch has not settled yet.
        const awaiting = yieldApiActionFixture({
          id: "deposit",
          intent: "enter",
          status: "SUCCESS",
          type: "STAKE",
          yieldId: vault.id,
        });
        const polling = (s: {
          readonly subscriptions: ReadonlyArray<string>;
        }) => s.subscriptions.some((key) => key.startsWith("settlement"));
        const s = yield* Story.make(ActivityPageNoDeps, {});
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, walletShare(wallet))
          .shared(ActivityFilterKey, "all")
          .loaded("providers", new Map())
          .loaded("allCount", 1)
          .keepPending("categoryCounts")
          .loaded("feed", [
            {
              actions: [{ _tag: "yield", action: awaiting }],
              total: 2,
              next: page(["a1"], "more", 2).next,
            },
          ])
          .loaded("yields", { yieldId: vault.id }, vault);
        assert.isTrue(polling(s));

        s.send(ActivityPageMessage.AwaitedSettlement())
          .expectExact(ReloadActivity)
          .resolve(ReloadActivity, Component.noop);

        // Older pages the user loaded stay: a reload would drop them.
        s.send(ActivityPageMessage.PressedLoadMore())
          .loadedMore("feed", page(["a1"], null, 2))
          .loaded("yields", { yieldId: stake.id }, stake);
        assert.isFalse(polling(s));
      })
  );
});
