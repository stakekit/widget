import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import { ExternalRequest } from "../../../../src/domain/earn/external-request.ts";
import {
  ActionId,
  TransactionHash,
  TransactionId,
} from "../../../../src/domain/identity/identifiers.ts";
import {
  ActionPageMessage,
  ActivityActionPageNoDeps,
  OpenExplorer,
} from "../../../../src/features/activity/components/action-page.ts";
import { ActivityFilterKey } from "../../../../src/features/activity/components/activity-filter-key.ts";
import { ReloadActivity } from "../../../../src/features/activity/components/activity-page.ts";
import { TrackEvent } from "../../../../src/features/tracking/views.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import {
  YieldFlow,
  YieldFlowRoute,
} from "../../../../src/features/yield-transaction-flow/views.ts";
import { walletScopeFromState } from "../../../../src/services/wallet/wallet-scope-adapter.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../../fixtures/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { unreachable } from "../../../support/queries.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { stake } from "../../yield-transaction-flow/fixtures.ts";
import { trackingInstanceShare } from "../fixtures.ts";

const wallet = connectedWallet();
const scope = walletScopeFromState(wallet)!;
const now = DateTime.makeUnsafe("2026-01-02T10:00:00Z");
const actionId = ActionId.make("a1");
const params = { actionId };
const details = YieldFlowRoute.ActivityAction({ params });

const action = (status: "SUCCESS" | "WAITING_FOR_NEXT" = "SUCCESS") =>
  yieldApiActionFixture({
    id: actionId,
    yieldId: stake.id,
    status,
    amount: "1.25",
    createdAt: DateTime.makeUnsafe("2026-01-02T09:00:00Z"),
    transactions: [
      yieldApiTransactionFixture({
        id: "t1",
        type: "STAKE",
        status: "CONFIRMED",
        hash: Schema.decodeSync(TransactionHash)(
          "0x03fa9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7ee314"
        ),
        explorerUrl: "https://explorer.test/stake",
      }),
    ],
  });

const feedOf = (actions: ReadonlyArray<ReturnType<typeof action>>) => [
  {
    actions: actions.map((found) => ({
      _tag: "yield" as const,
      action: found,
    })),
    total: actions.length,
    borrowUnavailable: false,
    next: null,
  },
];

const props = {
  target: { _tag: "yield" as const, actionId },
  route: details,
  owner: scope,
};
const pageView = 'track-page:"Stake review","null"';
const receipt = Locator.testId("activity-details-receipt");

/** An action's details for a connected wallet whose feed loaded. */
const actionPage = (
  feed: ReadonlyArray<ReturnType<typeof action>>,
  route: Extract<
    YieldFlowRoute,
    { _tag: "ActivityAction" | "ActivityActionSteps" }
  > = details,
  at: DateTime.Utc = now
) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ActivityActionPageNoDeps, {
      ...props,
      route,
    });
    s.shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, walletShare(wallet))
      .shared(ActivityFilterKey, "all")
      .given((model) => ({ ...model, now: at }))
      .loaded("providers", new Map())
      .loaded("allCount", { yield: feed.length, borrow: 0 });
    if (feed.length > 0) s.keepPending("categoryCounts");
    return s.loaded("feed", feedOf(feed));
  });

/** The details of the action the Activity list selected by default. */
const defaultSelection = (feed: ReadonlyArray<ReturnType<typeof action>>) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(ActivityActionPageNoDeps, {
      ...props,
      route: null,
      selectedByDefault: true,
      placement: "pane",
    });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, walletShare(wallet))
      .shared(ActivityFilterKey, "all")
      .given((model) => ({ ...model, now }))
      .loaded("providers", new Map())
      .loaded("allCount", { yield: feed.length, borrow: 0 })
      .keepPending("categoryCounts")
      .loaded("feed", feedOf(feed));
  });

describe("Activity action page", () => {
  it.effect(
    "shows the action's receipt from the feed, once its yield loads",
    () =>
      Effect.gen(function* () {
        const s = yield* actionPage([action()]);
        s.loaded("yields", { yieldId: stake.id }, stake)
          .expect(HtmlLocator.role("heading", { name: "Deposited ETH" }))
          .toExist()
          .expect(receipt)
          .toHaveText(/\+1\.25 ETH/)
          .expect(Locator.text("0x03fa…e314", { exact: true }))
          .toExist();
        // A Yield action's details are its continuation's Review.
        assert.include(s.subscriptions, pageView);
      })
  );

  it.effect("reads the action on its own when the feed doesn't hold it", () =>
    Effect.gen(function* () {
      const s = yield* actionPage([]);
      s.loaded("yieldAction", action())
        .loaded("yields", { yieldId: stake.id }, stake)
        .expect(receipt)
        .toExist();
    })
  );

  it.effect("leaves for Activity when the wallet holds no such action", () =>
    Effect.gen(function* () {
      const s = yield* actionPage([]);
      s.loaded("yieldAction", null).expectExact(Router.Replace);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: { _tag: "Activity", params: {}, search: {} },
      });
      s.resolve(Router.Replace, "navigated");
    })
  );

  it.effect("loads an action that failed to load again", () =>
    Effect.gen(function* () {
      const s = yield* actionPage([]);
      s.loadFailed("yieldAction", unreachable("action"))
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(ReloadActivity)
        .resolve(ReloadActivity, Component.noop);
    })
  );

  it.effect("opens a transaction on its explorer", () =>
    Effect.gen(function* () {
      const s = yield* actionPage([action()]);
      s.loaded("yields", { yieldId: stake.id }, stake)
        .click(HtmlLocator.role("button", { name: "View on explorer" }))
        .expectExact(OpenExplorer, TrackEvent);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        url: "https://explorer.test/stake",
      });
      s.resolve(OpenExplorer, Component.noop).resolve(
        TrackEvent,
        Component.noop
      );
    })
  );

  it.effect("continues a waiting action under its receipt", () =>
    Effect.gen(function* () {
      const waiting = action("WAITING_FOR_NEXT");
      const s = yield* actionPage([waiting]);
      s.loaded("yields", { yieldId: stake.id }, stake)
        .expect(childOf(YieldFlow, "continuation"))
        .toExist();
      const flow = s.get(childOf(YieldFlow, "continuation")) as unknown as {
        readonly props: { readonly continuation: unknown };
      };
      assert.deepInclude(flow.props.continuation, {
        action: waiting,
        yieldDto: stake,
        owner: scope,
      });
    })
  );

  it.effect(
    "checks the Solana detail before offering an external continuation from the list",
    () =>
      Effect.gen(function* () {
        const approval = yieldApiTransactionFixture({
          network: "solana",
          id: "approval",
          status: "CONFIRMED",
          hash: Schema.decodeSync(TransactionHash)("2".repeat(88)),
          external: ExternalRequest.cases.Broadcast.make({
            id: "workspace:approval",
          }),
        });
        const step = yieldApiTransactionFixture({
          network: "solana",
          id: "stake",
          stepIndex: 1,
          unsignedTransaction: "payload",
        });
        const listed = {
          ...action("WAITING_FOR_NEXT"),
          transactions: [approval, step],
        };
        const s = yield* actionPage([listed]);
        s.keepPending("yieldAction")
          .expect(childOf(YieldFlow, "continuation"))
          .toBeAbsent()
          .loaded("yieldAction", {
            ...listed,
            transactions: [
              approval,
              {
                ...step,
                unsignedTransaction: null,
                expiresAt: DateTime.makeUnsafe("2026-01-01T00:00:00Z"),
              },
            ],
          })
          .loaded("yields", { yieldId: stake.id }, stake)
          .expect(Locator.testId("activity-details-continuation-expired"))
          .toExist()
          .expect(childOf(YieldFlow, "continuation"))
          .toBeAbsent();
      })
  );

  it.effect(
    "stops offering a Solana step from its detail once the list saw it sent",
    () =>
      Effect.gen(function* () {
        const step = (
          id: string,
          stepIndex: number,
          external: ExternalRequest | null
        ) =>
          yieldApiTransactionFixture({
            network: "solana",
            id,
            stepIndex,
            status: external === null ? "CREATED" : "CONFIRMED",
            unsignedTransaction: external === null ? "payload" : null,
            external,
          });
        const sent = (id: string) =>
          ExternalRequest.cases.Broadcast.make({ id });
        const approval = step("approval", 0, sent("workspace:approval"));
        const read = (...transactions: ReadonlyArray<typeof approval>) => ({
          ...action("WAITING_FOR_NEXT"),
          transactions,
        });
        const before = read(
          approval,
          step("stake", 1, null),
          step("lock", 2, null)
        );
        const after = read(
          approval,
          step("stake", 1, sent("workspace:stake")),
          step("lock", 2, null)
        );
        const s = yield* actionPage([before]);
        s.loaded("yieldAction", before)
          .loaded("yields", { yieldId: stake.id }, stake)
          .expect(childOf(YieldFlow, "continuation"))
          .toExist()
          .loaded("feed", feedOf([after]))
          .expect(childOf(YieldFlow, "continuation"))
          .toBeAbsent()
          .loaded("yieldAction", after)
          .loaded("yields", { yieldId: stake.id }, stake)
          .expect(childOf(YieldFlow, "continuation"))
          .toExist();
      })
  );

  it.effect("offers no continuation once the action can't continue", () =>
    Effect.gen(function* () {
      // A week after the action was created, its wait has run out.
      const s = yield* actionPage(
        [action("WAITING_FOR_NEXT")],
        details,
        DateTime.makeUnsafe("2026-01-10T10:00:00Z")
      );
      s.loaded("yields", { yieldId: stake.id }, stake)
        .expect(receipt)
        .toExist()
        .expect(childOf(YieldFlow))
        .toBeAbsent();
    })
  );

  it.effect.each([
    ["STAKE", { _tag: "Earn", params: {}, search: {} }],
    ["UNSTAKE", { _tag: "Positions", params: {}, search: {} }],
  ] as const)(
    "starts an expired %s again from where its Review is",
    ([type, route]) =>
      Effect.gen(function* () {
        const s = yield* actionPage([
          yieldApiActionFixture({
            id: actionId,
            yieldId: stake.id,
            status: "WAITING_FOR_NEXT",
            amount: "1.25",
            createdAt: DateTime.makeUnsafe("2026-01-02T09:00:00Z"),
            type,
            transactions: [
              yieldApiTransactionFixture({
                id: "approval",
                status: "CONFIRMED",
                external: ExternalRequest.cases.Broadcast.make({
                  id: "workspace:approval",
                }),
              }),
              yieldApiTransactionFixture({
                id: "next",
                stepIndex: 1,
                unsignedTransaction: null,
                expiresAt: DateTime.makeUnsafe("2026-01-01T00:00:00Z"),
              }),
            ],
          }),
        ]);
        s.loaded("yields", { yieldId: stake.id }, stake)
          .click(HtmlLocator.role("button", { name: "Start again" }))
          .expectExact(Router.Push);
        assert.deepStrictEqual(s.pending[0]?.command.args, { route });
        s.resolve(Router.Push, "navigated");
      })
  );

  it.effect(
    "stops offering a Solana step once discovery saw Yield withhold its payload",
    () =>
      Effect.gen(function* () {
        const step = yieldApiTransactionFixture({
          network: "solana",
          id: "stake",
          stepIndex: 1,
          unsignedTransaction: "payload",
        });
        const read = (next: typeof step) => ({
          ...action("WAITING_FOR_NEXT"),
          transactions: [
            yieldApiTransactionFixture({
              network: "solana",
              id: "approval",
              status: "CONFIRMED",
              external: ExternalRequest.cases.Broadcast.make({
                id: "workspace:approval",
              }),
            }),
            next,
          ],
        });
        const valid = read(step);
        const s = yield* HtmlScene.make(ActivityActionPageNoDeps, props);
        s.shared(WidgetInstanceKey, yield* trackingInstanceShare(scope.address))
          .shared(WalletKey, walletShare(wallet))
          .shared(ActivityFilterKey, "all")
          .given((model) => ({ ...model, now }))
          .loaded("providers", new Map())
          .loaded("allCount", { yield: 1, borrow: 0 })
          .keepPending("categoryCounts")
          .loaded("external", { actions: [valid], progress: new Map() })
          .loaded("feed", feedOf([valid]))
          .loaded("yieldAction", valid)
          .loaded("yields", { yieldId: stake.id }, stake)
          .expect(childOf(YieldFlow, "continuation"))
          .toExist()
          .loaded("external", {
            actions: [
              read({
                ...step,
                unsignedTransaction: null,
                expiresAt: DateTime.makeUnsafe("2026-01-01T00:00:00Z"),
              }),
            ],
            progress: new Map(),
          })
          .expect(Locator.testId("activity-details-continuation-expired"))
          .toExist()
          .expect(childOf(YieldFlow, "continuation"))
          .toBeAbsent();
      })
  );

  it.effect("shows only the continuation on its Steps", () =>
    Effect.gen(function* () {
      const s = yield* actionPage(
        [action("WAITING_FOR_NEXT")],
        YieldFlowRoute.ActivityActionSteps({ params })
      );
      s.keepPending("yields")
        .expect(childOf(YieldFlow, "continuation"))
        .toExist()
        .expect(receipt)
        .toBeAbsent();
      assert.notInclude(s.subscriptions, pageView);
    })
  );

  it.effect(
    "shows the action the list selected by default, as its Review",
    () =>
      Effect.gen(function* () {
        const s = yield* defaultSelection([action()]);
        s.loaded("yields", { yieldId: stake.id }, stake)
          .expect(receipt)
          .toExist()
          .expectNone();
        assert.include(s.subscriptions, pageView);
      })
  );

  it.effect(
    "shows the feed's refreshed outcome over a request discovery still holds",
    () =>
      Effect.gen(function* () {
        const id = "workspace:t1";
        const request = (external: ExternalRequest) =>
          yieldApiActionFixture({
            id: actionId,
            yieldId: stake.id,
            status: external._tag === "Pending" ? "WAITING_FOR_NEXT" : "FAILED",
            amount: "1.25",
            createdAt: DateTime.makeUnsafe("2026-01-02T09:00:00Z"),
            transactions: [
              yieldApiTransactionFixture({
                id: "t1",
                type: "STAKE",
                status:
                  external._tag === "Pending"
                    ? "WAITING_FOR_SIGNATURE"
                    : "FAILED",
                external,
              }),
            ],
          });
        const s = yield* HtmlScene.make(ActivityActionPageNoDeps, props);
        s.shared(WidgetInstanceKey, yield* trackingInstanceShare(scope.address))
          .shared(WalletKey, walletShare(wallet))
          .shared(ActivityFilterKey, "all")
          .given((model) => ({ ...model, now }))
          .loaded("providers", new Map())
          .loaded("allCount", { yield: 1, borrow: 0 })
          .keepPending("categoryCounts")
          // Discovery last saw the request held and approved by the host...
          .loaded("external", {
            actions: [request(ExternalRequest.cases.Pending.make({ id }))],
            progress: new Map([[TransactionId.make("t1"), { approved: true }]]),
          })
          // ...while the feed's refresh already holds the host's rejection.
          .loaded(
            "feed",
            feedOf([
              request(
                ExternalRequest.cases.Ended.make({ id, outcome: "REJECTED" })
              ),
            ])
          )
          .loaded("yields", { yieldId: stake.id }, stake)
          .expect(Locator.text("Rejected in your wallet"))
          .toExist()
          .expect(Locator.text("Approved, waiting for broadcast"))
          .toBeAbsent();
      })
  );

  it.effect("gives a default selection that can continue its own route", () =>
    Effect.gen(function* () {
      const s = yield* defaultSelection([action("WAITING_FOR_NEXT")]);
      s.loaded("yields", { yieldId: stake.id }, stake)
        .subscription(
          `continue:"${actionId}"`,
          ActionPageMessage.ContinuesFromDefault()
        )
        .expectExact(Router.Replace);
      assert.deepStrictEqual(s.pending[0]?.command.args, {
        route: { _tag: "ActivityAction", params, search: {} },
      });
      s.resolve(Router.Replace, "navigated");
    })
  );
});

describe("Activity action page logic", () => {
  it.effect("keeps a continued action's flow once it ran its Steps", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ActivityActionPageNoDeps, props);
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(wallet))
        .shared(ActivityFilterKey, "all")
        .keepPending("providers")
        .keepPending("allCount")
        .keepPending("feed")
        .keepPending("yieldAction");
      assert.isFalse(s.model.continued);

      s.props({
        ...props,
        route: YieldFlowRoute.ActivityActionSteps({ params }),
      });
      assert.isTrue(s.model.continued);
    })
  );

  it.effect("shows and hides a transaction's raw error", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ActivityActionPageNoDeps, props);
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(wallet))
        .shared(ActivityFilterKey, "all")
        .keepPending("providers")
        .keepPending("allCount")
        .keepPending("feed")
        .keepPending("yieldAction")
        .send(ActionPageMessage.ToggledErrorDetails({ id: "t1", open: true }))
        .send(ActionPageMessage.ToggledErrorDetails({ id: "t2", open: true }));
      assert.deepStrictEqual(s.model.openErrors, ["t1", "t2"]);

      s.send(ActionPageMessage.ToggledErrorDetails({ id: "t1", open: false }));
      assert.deepStrictEqual(s.model.openErrors, ["t2"]);
    })
  );
});
