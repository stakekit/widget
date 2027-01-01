import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { ToggleGroup } from "effect/ui/kit";
import { Locator, Story } from "effect/ui/testing";

import { BorrowActivityAction } from "../../../../src/domain/borrow/responses.ts";
import type { YieldAction } from "../../../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../../../src/domain/earn/external-request.ts";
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
import { feedArgs } from "../../../../src/features/activity/model/feed-args.ts";
import {
  ConnectWalletState,
  WalletKey,
} from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { walletScopeFromState } from "../../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  borrowIntegrations,
  borrowMarkets,
  makeBorrowMarket,
} from "../../../fixtures/borrow.ts";
import {
  confidentialYieldFixture,
  yieldApiActionFixture,
  yieldApiTransactionFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { unreachable } from "../../../support/queries.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { stake } from "../../yield-transaction-flow/fixtures.ts";
import { trackingInstanceShare } from "../fixtures.ts";

const wallet = connectedWallet();
const scope = walletScopeFromState(wallet)!;
const stakeFeed = feedArgs(scope, "stake", false, false)!;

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
  total = ids.length,
  borrowUnavailable = false
) => ({
  borrowUnavailable,
  actions: ids.map((id) => ({ _tag: "yield" as const, action: action(id) })),
  total,
  next:
    next === null
      ? null
      : {
          yield: { buffered: [], nextOffset: ids.length, total },
          borrow: { buffered: [], nextOffset: null, total: 0 },
          borrowUnavailable,
        },
});

const rows = Locator.testId("activity-list-item");

const yieldTarget = (id: string) => ({
  _tag: "yield" as const,
  actionId: ActionId.make(id),
});

/** The Activity tab of a connected wallet, on the All filter. */
const activity = (filter: "all" | "stake" | "borrow" | "other" = "all") =>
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
      s.loaded("allCount", { yield: 2, borrow: 0 })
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

  it.effect("lists rows that open a page as plain buttons, not toggles", () =>
    Effect.gen(function* () {
      const s = yield* activity();
      s.loaded("allCount", { yield: 1, borrow: 0 })
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1"])])
        .loaded("yields", { yieldId: stake.id }, stake)
        .expect(rows)
        .toHaveAttribute("aria-pressed", false);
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
      s.loaded("allCount", { yield: 0, borrow: 0 })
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
      s.loaded("allCount", { yield: 1, borrow: 0 })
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

  it.effect("offers to load the older actions after a refresh failed", () =>
    Effect.gen(function* () {
      const s = yield* activity();
      s.loaded("allCount", { yield: 2, borrow: 0 })
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1"], "more", 2)])
        .loaded("yields", { yieldId: stake.id }, stake)
        .loadFailed("feed", unreachable("activity"))
        .expect(rows)
        .toHaveCount(1)
        .click(
          Locator.inside(
            Locator.testId("activity-load-more-error"),
            HtmlLocator.role("button", { name: "Try again" })
          )
        )
        .loadedMore("feed", page(["a2"], null, 2))
        .expect(rows)
        .toHaveCount(2);
    })
  );

  it.effect(
    "keeps the filter with the shell, and reads each chip's feed ahead",
    () =>
      Effect.gen(function* () {
        const s = yield* activity();
        s.loaded("allCount", { yield: 2, borrow: 0 })
          .loadedMany("categoryCounts", [
            { args: stakeFeed, value: { yield: 2, borrow: 0 } },
            {
              args: feedArgs(scope, "defi", false, false)!,
              value: { yield: 0, borrow: 0 },
            },
            {
              args: feedArgs(scope, "rwa", false, false)!,
              value: { yield: 0, borrow: 0 },
            },
            {
              args: feedArgs(scope, "borrow", false, false)!,
              value: { yield: 0, borrow: 0 },
            },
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
      s.loaded("allCount", { yield: 1, borrow: 0 })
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
        .emitted(ActivityPageEvents.Listed({ newest: null }))
        .loaded("allCount", { yield: 2, borrow: 0 })
        .emitted(ActivityPageEvents.Listed({ newest: null }))
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1", "a2"])])
        // Its rows wait on their yields: it shows none yet.
        .emitted(ActivityPageEvents.Listed({ newest: null }))
        .loaded("yields", { yieldId: stake.id }, stake)
        .expect(Locator.testId("activity-list-item-selected"))
        .toHaveCount(1)
        .expect(rows)
        .toHaveCount(1)
        .emitted(ActivityPageEvents.Listed({ newest: yieldTarget("a1") }));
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
        .loaded("allCount", { yield: 2, borrow: 0 })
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

describe("Activity page when Borrow history fails", () => {
  const notice = Locator.testId("activity-borrow-unavailable");
  const retry = Locator.inside(
    notice,
    HtmlLocator.role("button", { name: "Try again" })
  );
  const reloadArgs = {
    owner: { address: scope.address, network: scope.network },
  };
  /** Counts of the chips' feeds, with Borrow's unknown. */
  const counts = (staked: number) => [
    { args: stakeFeed, value: { yield: staked, borrow: 0 } },
    {
      args: feedArgs(scope, "defi", false, false)!,
      value: { yield: 0, borrow: 0 },
    },
    {
      args: feedArgs(scope, "rwa", false, false)!,
      value: { yield: 0, borrow: 0 },
    },
    {
      args: feedArgs(scope, "borrow", false, false)!,
      value: { yield: 0, borrow: null },
    },
  ];

  it.effect.each(["all", "borrow"] as const)(
    "offers a retry in place of the empty state (%s)",
    (filter) =>
      Effect.gen(function* () {
        const s = yield* activity(filter);
        s.loaded("allCount", { yield: 0, borrow: null })
          .loadedMany("categoryCounts", counts(0))
          .resolve(PrefetchFeeds, Component.noop)
          .loaded("feed", [page([], null, 0, true)])
          .expect(notice)
          .toHaveText(/Some Borrow activity could not be loaded/)
          .expect(Locator.testId("activity-empty"))
          .toBeAbsent()
          .expect(Locator.testId("activity-filter-empty"))
          .toBeAbsent()
          .click(retry)
          .expectExact(ReloadActivity);
        assert.deepStrictEqual(s.pending[0]?.command.args, reloadArgs);
        s.resolve(ReloadActivity, Component.noop);
      })
  );

  it.effect("tells it over a feed that is empty before the counts load", () =>
    Effect.gen(function* () {
      const s = yield* activity();
      s.keepPending("allCount")
        .loaded("feed", [page([], null, 0, true)])
        .expect(notice)
        .toExist()
        .expect(Locator.testId("activity-empty"))
        .toBeAbsent();
    })
  );

  it.effect("keeps the Yield rows, and a Borrow chip without a count", () =>
    Effect.gen(function* () {
      const s = yield* activity("borrow");
      const chip = (name: string) => HtmlLocator.role("button", { name });
      s.loaded("allCount", { yield: 2, borrow: null })
        .loadedMany("categoryCounts", counts(2))
        .resolve(PrefetchFeeds, Component.noop)
        .loaded("feed", [page([], null, 0, true)])
        // The filter the user chose stays chosen.
        .expect(chip("Borrow"))
        .toHaveAttribute("aria-pressed", "true")
        .expect(chip("All"))
        .toExist()
        .expect(chip("Stake2"))
        .toExist()
        .shared(ActivityFilterKey, "all")
        .loaded("feed", [page(["a1", "a2"], null, 2, true)])
        .loaded("yields", { yieldId: stake.id }, stake)
        .expect(rows)
        .toHaveCount(2)
        .expect(notice)
        .toExist();
    })
  );

  it.effect("keeps the chips when the All count fails to refresh", () =>
    Effect.gen(function* () {
      const s = yield* activity("stake");
      s.loaded("allCount", { yield: 2, borrow: 0 })
        .loadedMany("categoryCounts", counts(2))
        .resolve(PrefetchFeeds, Component.noop)
        .loaded("feed", [page(["a1", "a2"])])
        .loaded("yields", { yieldId: stake.id }, stake)
        .loadFailed("allCount", unreachable("activity"))
        .expect(HtmlLocator.role("button", { name: "Stake2" }))
        .toHaveAttribute("aria-pressed", "true");
    })
  );

  it.effect("says nothing of Borrow on a filter without it", () =>
    Effect.gen(function* () {
      const s = yield* activity("stake");
      s.loaded("allCount", { yield: 2, borrow: null })
        .loadedMany("categoryCounts", counts(2))
        .resolve(PrefetchFeeds, Component.noop)
        .loaded("feed", [page([])])
        .expect(notice)
        .toBeAbsent()
        .expect(Locator.testId("activity-filter-empty"))
        .toExist()
        // Neither chip can say how many it holds.
        .expect(HtmlLocator.role("button", { name: "All" }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Borrow" }))
        .toExist();
    })
  );

  it.effect("tells a failure on a later page", () =>
    Effect.gen(function* () {
      const s = yield* activity();
      s.loaded("allCount", { yield: 2, borrow: 2 })
        .keepPending("categoryCounts")
        .loaded("feed", [page(["a1"], "more", 4)])
        .loaded("yields", { yieldId: stake.id }, stake)
        .expect(notice)
        .toBeAbsent()
        .loaded("feed", [page(["a1"], "more", 4), page(["a2"], null, 4, true)])
        .expect(rows)
        .toHaveCount(2)
        .expect(notice)
        .toExist();
    })
  );
});

describe("Activity page with External Requests", () => {
  const request = { id: "workspace:t1" };
  /** One read of the wallet's only action, whose step stands at `external`. */
  const read = (
    status: "FAILED" | "WAITING_FOR_NEXT",
    external: ExternalRequest | null
  ) =>
    yieldApiActionFixture({
      id: "a1",
      yieldId: stake.id,
      status,
      amount: "1",
      createdAt: DateTime.makeUnsafe("2026-01-01T10:00:00Z"),
      transactions: [
        yieldApiTransactionFixture({
          id: "t1",
          type: "STAKE",
          status: status === "FAILED" ? "FAILED" : "WAITING_FOR_SIGNATURE",
          unsignedTransaction: "payload",
          external,
        }),
      ],
    });
  const held = read(
    "WAITING_FOR_NEXT",
    ExternalRequest.cases.Pending.make(request)
  );

  /** The tab while discovery holds the action pending and the feed `listed`. */
  const tracked = (filter: "all" | "pending", listed: YieldAction) =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ActivityPageNoDeps, {});
      return s
        .shared(WidgetInstanceKey, yield* trackingInstanceShare(scope.address))
        .shared(WalletKey, walletShare(wallet))
        .shared(ActivityFilterKey, filter)
        .given((model) => ({
          ...model,
          now: DateTime.makeUnsafe("2026-01-01T11:00:00Z"),
        }))
        .loaded("providers", new Map())
        .loaded("allCount", { yield: 1, borrow: 0 })
        .keepPending("categoryCounts")
        .loaded("external", { actions: [held], progress: new Map() })
        .loaded("feed", [
          {
            actions: [{ _tag: "yield", action: listed }],
            borrowUnavailable: false,
            total: 1,
            next: null,
          },
        ])
        .loaded("yields", { yieldId: stake.id }, stake);
    });

  it.effect("shows on a feed row the request discovery already knows of", () =>
    Effect.gen(function* () {
      const s = yield* tracked("all", read("WAITING_FOR_NEXT", null));
      s.expect(rows)
        .toHaveCount(1)
        .expect(rows)
        .toHaveText(/Waiting for approval/);
    })
  );

  it.effect(
    "keeps a feed row that ended over a request discovery still holds",
    () =>
      Effect.gen(function* () {
        const s = yield* tracked(
          "all",
          read(
            "FAILED",
            ExternalRequest.cases.Ended.make({
              ...request,
              outcome: "REJECTED",
            })
          )
        );
        s.expect(rows)
          .toHaveCount(1)
          .expect(rows)
          .toHaveText(/Request rejected/);
      })
  );

  it.effect("lists under Pending a request the feed has not caught up to", () =>
    Effect.gen(function* () {
      const s = yield* tracked("pending", read("WAITING_FOR_NEXT", null));
      s.expect(rows)
        .toHaveCount(1)
        .expect(rows)
        .toHaveText(/Waiting for approval/);
    })
  );

  it.effect(
    "selects the newest pending request as discovery finds and the clock expires it",
    () =>
      Effect.gen(function* () {
        const at = (time: string) => DateTime.makeUnsafe(`2026-01-01T${time}Z`);
        const waiting = (
          id: string,
          createdAt: string,
          expiresAt?: DateTime.Utc
        ) =>
          yieldApiActionFixture({
            id,
            yieldId: stake.id,
            status: "WAITING_FOR_NEXT",
            amount: "1",
            createdAt: at(createdAt),
            transactions: [
              yieldApiTransactionFixture({
                id: `${id}-sent`,
                type: "STAKE",
                status: "CONFIRMED",
                external: ExternalRequest.cases.Broadcast.make({
                  id: `workspace:${id}`,
                }),
              }),
              yieldApiTransactionFixture({
                id: `${id}-next`,
                type: "STAKE",
                status: "WAITING_FOR_SIGNATURE",
                stepIndex: 1,
                unsignedTransaction: "payload",
                ...(expiresAt && { expiresAt }),
              }),
            ],
          });
        const older = waiting("older", "09:00:00");
        const newer = waiting("newer", "10:00:00", at("11:30:00"));
        const listed = (id: string) =>
          ActivityPageEvents.Listed({
            newest: { _tag: "yield", actionId: ActionId.make(id) },
          });
        const s = yield* Story.make(ActivityPageNoDeps, {
          selectsNewest: true,
        });
        s.shared(WidgetInstanceKey, yield* trackingInstanceShare(scope.address))
          .shared(WalletKey, walletShare(wallet))
          .shared(ActivityFilterKey, "pending")
          .given((model) => ({ ...model, now: at("11:00:00") }))
          .loaded("providers", new Map())
          // Every input lists again; nothing shows until the request does.
          .emitted(ActivityPageEvents.Listed({ newest: null }))
          .loaded("allCount", { yield: 1, borrow: null })
          .emitted(ActivityPageEvents.Listed({ newest: null }))
          .keepPending("categoryCounts")
          .loaded("external", { actions: [older], progress: new Map() })
          // Its row waits on its yield: it shows none yet.
          .emitted(ActivityPageEvents.Listed({ newest: null }))
          .loaded("feed", [page([])])
          .emitted(ActivityPageEvents.Listed({ newest: null }))
          .loaded("yields", { yieldId: stake.id }, stake)
          .emitted(listed("older"))
          .loaded("external", { actions: [older, newer], progress: new Map() })
          .emitted(listed("newer"))
          .send(ActivityPageMessage.Ticked({ now: at("11:31:00") }))
          .emitted(listed("older"));
      })
  );

  it.effect(
    "offers the next step past an approval the host rejected late",
    () =>
      Effect.gen(function* () {
        const action = yieldApiActionFixture({
          id: "a1",
          yieldId: stake.id,
          status: "WAITING_FOR_NEXT",
          amount: "1",
          createdAt: DateTime.makeUnsafe("2026-01-01T10:00:00Z"),
          transactions: [
            yieldApiTransactionFixture({
              id: "t1",
              type: "APPROVAL",
              status: "SKIPPED",
              external: ExternalRequest.cases.Ended.make({
                ...request,
                outcome: "REJECTED",
              }),
            }),
            yieldApiTransactionFixture({
              id: "t2",
              type: "STAKE",
              status: "WAITING_FOR_SIGNATURE",
              stepIndex: 1,
              unsignedTransaction: "payload",
            }),
          ],
        });
        const s = yield* tracked("all", action);
        s.expect(rows)
          .toHaveCount(1)
          .expect(rows)
          .toHaveText(/Ready to continue/);
      })
  );

  it.effect("shows all the activity once the feed saw the request end", () =>
    Effect.gen(function* () {
      const s = yield* tracked(
        "pending",
        read(
          "FAILED",
          ExternalRequest.cases.Ended.make({ ...request, outcome: "REJECTED" })
        )
      );
      s.expect(rows)
        .toHaveText(/Request rejected/)
        .expect(HtmlLocator.role("button", { name: /Pending/ }))
        .toBeAbsent();
    })
  );
});

describe("Activity page's newest action", () => {
  const now = DateTime.makeUnsafe("2026-01-01T11:00:00Z");
  const createdAt = DateTime.makeUnsafe("2026-01-01T10:00:00Z");
  const waiting = (
    id: string,
    transaction: Parameters<typeof yieldApiTransactionFixture>[0],
    at = createdAt
  ) =>
    yieldApiActionFixture({
      id,
      yieldId: stake.id,
      status: "WAITING_FOR_NEXT",
      createdAt: at,
      transactions: [
        yieldApiTransactionFixture({
          id: `${id}-step`,
          status: "WAITING_FOR_SIGNATURE",
          unsignedTransaction: "payload",
          ...transaction,
        }),
      ],
    });
  /** An action whose step the host holds. */
  const held = (id: string, at = createdAt) =>
    waiting(
      id,
      { external: ExternalRequest.cases.Pending.make({ id: `request:${id}` }) },
      at
    );
  const discovered = (...actions: ReadonlyArray<YieldAction>) => ({
    actions,
    progress: new Map(),
  });

  /** The list beside the details pane, before anything loaded. */
  const listing = (filter: "all" | "other" | "pending") =>
    Effect.gen(function* () {
      const s = yield* Story.make(ActivityPageNoDeps, { selectsNewest: true });
      return s
        .shared(WidgetInstanceKey, yield* trackingInstanceShare(scope.address))
        .shared(WalletKey, walletShare(wallet))
        .shared(ActivityFilterKey, filter);
    });
  type Listing = Story.Steps<typeof ActivityPageNoDeps>;

  /**
   * Takes `steps` one by one, and gives the action the page last listed first
   * meanwhile; undefined when it listed nothing.
   */
  const newestAfter = (
    s: Listing,
    ...steps: ReadonlyArray<(s: Listing) => unknown>
  ) =>
    steps
      .flatMap((step) => {
        step(s);
        const { emitted } = s.current;
        const [first, ...rest] = emitted;
        if (first !== undefined) s.emitted(first, ...rest);
        return emitted;
      })
      .at(-1)?.newest;

  const tick = (at: DateTime.Utc) => (s: Listing) =>
    s.send(ActivityPageMessage.Ticked({ now: at }));

  /** What the wallet's feed of one action reads, but for the providers. */
  const readFeed = (...actions: ReadonlyArray<YieldAction>) => [
    (s: Listing) => s.loaded("allCount", { yield: 1, borrow: 0 }),
    (s: Listing) => s.keepPending("categoryCounts"),
    (s: Listing) => s.loaded("external", discovered(...actions)),
    (s: Listing) => s.loaded("feed", [page(["a1"])]),
    (s: Listing) => s.loaded("yields", { yieldId: stake.id }, stake),
  ];
  const readProviders = (s: Listing) => s.loaded("providers", new Map());

  it.effect("is the pending one once the clock starts", () =>
    Effect.gen(function* () {
      const s = yield* listing("pending");
      newestAfter(s, readProviders, ...readFeed(held("request")));
      assert.deepStrictEqual(newestAfter(s, tick(now)), yieldTarget("request"));
    })
  );

  it.effect("follows a new External Request", () =>
    Effect.gen(function* () {
      const s = yield* listing("pending");
      newestAfter(s, readProviders, ...readFeed(held("request")), tick(now));
      assert.deepStrictEqual(
        newestAfter(s, (listed) =>
          listed.loaded(
            "external",
            discovered(
              held("request"),
              held("newer", DateTime.add(createdAt, { minutes: 5 }))
            )
          )
        ),
        yieldTarget("newer")
      );
    })
  );

  it.effect("stays while the yield of a newer request loads", () =>
    Effect.gen(function* () {
      const other = yieldApiYieldFixture({ id: "other-yield" });
      const newer = {
        ...held("newer", DateTime.add(createdAt, { minutes: 5 })),
        yieldId: other.id,
      };
      const s = yield* listing("pending");
      newestAfter(s, readProviders, ...readFeed(held("request")), tick(now));
      assert.deepStrictEqual(
        newestAfter(s, (listed) =>
          listed.loaded("external", discovered(held("request"), newer))
        ),
        yieldTarget("request")
      );
      assert.deepStrictEqual(
        newestAfter(s, (listed) =>
          listed.loaded("yields", { yieldId: other.id }, other)
        ),
        yieldTarget("newer")
      );
    })
  );

  it.effect("moves on as the clock expires the first pending one", () =>
    Effect.gen(function* () {
      const expiring = waiting(
        "expiring",
        { expiresAt: DateTime.add(now, { seconds: 30 }) },
        DateTime.add(createdAt, { minutes: 5 })
      );
      const s = yield* listing("pending");
      newestAfter(s, readProviders, ...readFeed(expiring, held("request")));
      assert.deepStrictEqual(
        newestAfter(s, tick(now)),
        yieldTarget("expiring")
      );
      assert.deepStrictEqual(
        newestAfter(s, tick(DateTime.add(now, { minutes: 1 }))),
        yieldTarget("request")
      );
    })
  );

  it.effect("leaves Pending once nothing is, whatever the counts do", () =>
    Effect.gen(function* () {
      const s = yield* listing("pending");
      // Only the clock tells what still waits.
      assert.isNull(newestAfter(s, readProviders, ...readFeed()));
      assert.deepStrictEqual(newestAfter(s, tick(now)), yieldTarget("a1"));
    })
  );

  it.effect("is none while another wallet's feed loads", () =>
    Effect.gen(function* () {
      const s = yield* listing("all");
      assert.deepStrictEqual(
        newestAfter(s, readProviders, ...readFeed()),
        yieldTarget("a1")
      );
      assert.isNull(
        newestAfter(s, (listed) =>
          listed.shared(
            WalletKey,
            walletShare(
              connectedWallet({
                address: "0x2222222222222222222222222222222222222222",
              })
            )
          )
        )
      );
      s.keepPending("allCount").keepPending("external").keepPending("feed");
    })
  );

  it.effect("waits for the provider list", () =>
    Effect.gen(function* () {
      const s = yield* listing("all");
      assert.isNull(newestAfter(s, ...readFeed()));
      assert.deepStrictEqual(newestAfter(s, readProviders), yieldTarget("a1"));
    })
  );

  const market = makeBorrowMarket();
  const borrowRow = {
    _tag: "borrow" as const,
    network: "ethereum" as const,
    action: Schema.decodeSync(BorrowActivityAction)({
      action: "borrow",
      address: scope.address,
      createdAt: "2026-01-01T10:00:00.000Z",
      id: "b1",
      integrationId: market.integrationId,
      metadata: null,
      rawArguments: { amount: "100", marketId: market.id },
      status: "SUCCESS",
      transactions: [],
    }),
  };
  const readBorrow = {
    borrowMarkets: (s: Listing) =>
      s.loaded(
        "borrowMarkets",
        { network: "ethereum", scope: "all" },
        borrowMarkets(market)
      ),
    borrowIntegrations: (s: Listing) =>
      s.loaded("borrowIntegrations", borrowIntegrations()),
  };
  /** The first page of a feed, holding one Borrow action. */
  const readBorrowFeed = (next: "more" | null) => [
    readProviders,
    (s: Listing) => s.loaded("allCount", { yield: 1, borrow: 1 }),
    (s: Listing) => s.keepPending("categoryCounts"),
    (s: Listing) => s.loaded("external", discovered()),
    (s: Listing) =>
      s.loaded("feed", [{ ...page([], next, 2), actions: [borrowRow] }]),
  ];

  it.effect.each([
    ["borrowIntegrations", "borrowMarkets"],
    ["borrowMarkets", "borrowIntegrations"],
  ] as const)("is a Borrow action once %s, then %s load", ([first, last]) =>
    Effect.gen(function* () {
      const s = yield* listing("all");
      assert.isNull(newestAfter(s, ...readBorrowFeed(null), readBorrow[first]));
      assert.deepStrictEqual(newestAfter(s, readBorrow[last]), {
        _tag: "borrow",
        actionId: borrowRow.action.id,
      });
    })
  );

  it.effect("reads on for Other when Borrow's markets load last", () =>
    Effect.gen(function* () {
      const s = yield* listing("other");
      newestAfter(s, ...readBorrowFeed("more"), readBorrow.borrowIntegrations);
      assert.deepStrictEqual(s.loadingMore, []);

      newestAfter(s, readBorrow.borrowMarkets);
      assert.deepStrictEqual(s.loadingMore, ["feed"]);
      newestAfter(s, (listed) => listed.loadedMore("feed", page([])));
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
        .loaded("allCount", { yield: 4, borrow: 0 })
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
          .loaded("allCount", { yield: 3, borrow: 0 })
          .loadedMany("categoryCounts", [
            { args: stakeFeed, value: { yield: 2, borrow: 0 } },
            {
              args: feedArgs(scope, "defi", false, false)!,
              value: { yield: 0, borrow: 0 },
            },
            {
              args: feedArgs(scope, "rwa", false, false)!,
              value: { yield: 0, borrow: 0 },
            },
            {
              args: feedArgs(scope, "borrow", false, false)!,
              value: { yield: 0, borrow: 0 },
            },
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
          .loaded("allCount", { yield: 1, borrow: 0 })
          .keepPending("categoryCounts")
          .loaded("feed", [
            {
              actions: [{ _tag: "yield", action: awaiting }],
              borrowUnavailable: false,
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
