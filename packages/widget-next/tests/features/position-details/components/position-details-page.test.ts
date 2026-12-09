import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import { ApiRequestError } from "#legacy/services/api/resource-sources.ts";

import { ConfidentialBalances } from "../../../../src/features/portfolio/views.ts";
import { PositionDetailsPageNoDeps as CompactPage } from "../../../../src/features/position-details/components/compact/position-details-page.ts";
import { PositionDetailsPageNoDeps as DashboardPage } from "../../../../src/features/position-details/components/dashboard/position-details-page.ts";
import {
  PositionDetailsMessage,
  PresentYieldError,
  RetryPositionDetails,
} from "../../../../src/features/position-details/components/position-details-page.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import {
  earnPosition,
  positionYield,
} from "../../portfolio/components/positions-fixtures.ts";

const props = {
  integrationId: positionYield.id,
  balanceId: "default",
} as const;
const offline = new ApiRequestError({
  cause: new Error("offline"),
  failure: { _tag: "Unreachable" },
  operation: "yield",
});

/** A position's page with a connected wallet whose other sources loaded. */
const page = (component: typeof CompactPage) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(component, props);
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, walletShare(connectedWallet()))
      .loaded("handles", new Map())
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .keepPending("rewardsSummary");
  });

const positionLost = `position-lost:"${props.integrationId}/default"`;
const pageView = `track-page:"positionDetails","${props.integrationId}"`;
const skeleton = Locator.testId("position-details-skeleton");
const summary = Locator.testId("position-summary");

describe("Compact position details page", () => {
  it.effect(
    "shows the position once it loads, without waiting for prices",
    () =>
      Effect.gen(function* () {
        const s = yield* page(CompactPage);
        s.expect(skeleton)
          .toExist()
          .loaded("opportunity", positionYield)
          .loaded("positions", { items: [earnPosition()] })
          .keepPending("prices")
          .expect(skeleton)
          .toBeAbsent()
          // The balance is valued by the API's amountUsd, not by prices.
          .expect(summary)
          .toHaveText(/\$5\.00/)
          .expect(summary)
          .toHaveText(/5\.00% APY/);
      })
  );

  it.effect("reports its view once its Yield loads, keyed by the Yield", () =>
    Effect.gen(function* () {
      const s = yield* page(CompactPage);
      s.keepPending("opportunity").keepPending("positions");
      assert.notInclude(s.subscriptions, pageView);
      s.loaded("opportunity", positionYield);
      assert.include(s.subscriptions, pageView);
    })
  );

  it.effect("loads a failed page again", () =>
    Effect.gen(function* () {
      const s = yield* page(CompactPage);
      s.loaded("positions", { items: [earnPosition()] })
        .loadFailed("opportunity", offline)
        .expectExact(PresentYieldError)
        .resolve(PresentYieldError, Component.noop)
        .expect(Locator.testId("position-details-load-failed"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(RetryPositionDetails)
        .resolve(RetryPositionDetails, Component.noop);
    })
  );

  it.effect(
    "leaves for the positions list once the wallet no longer holds it",
    () =>
      Effect.gen(function* () {
        const s = yield* page(CompactPage);
        s.loaded("opportunity", positionYield).loaded("positions", {
          items: [],
        });
        assert.include(s.subscriptions, positionLost);
        s.subscription(positionLost, PositionDetailsMessage.LostPosition())
          .expectExact(Router.Replace)
          .resolve(Router.Replace, "navigated");
      })
  );
});

describe("Dashboard position details page", () => {
  it.effect("shows the position in its details pane once it loads", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DashboardPage, props);
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .loaded("handles", new Map())
        .loaded("providers", new Map())
        .loaded("campaigns", [])
        .keepPending("rewardsSummary")
        .loaded("opportunity", positionYield)
        .loaded("positions", { items: [earnPosition()] })
        .keepPending("prices")
        .expect(summary)
        .toHaveText(/\$5\.00/);
    })
  );
});

describe("Position details page logic", () => {
  const given = {
    opportunity: positionYield,
    positions: { items: [earnPosition({ handle: `0x${"01".repeat(32)}` })] },
    handles: new Map(),
    providers: new Map(),
    campaigns: [],
  };

  it.effect("reveals the hidden balances and reports a failed reveal", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CompactPage, props);
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given(
          {
            now: null,
            reveal: "idle",
            detailsOpen: true,
            earnedInfoOpen: false,
          },
          given
        )
        .keepPending("prices")
        .keepPending("rewardsSummary")
        .send(PositionDetailsMessage.PressedReveal())
        .expectExact(ConfidentialBalances);
      assert.strictEqual(s.model.reveal, "revealing");

      // A second press waits for the reveal under way.
      s.send(PositionDetailsMessage.PressedReveal());
      assert.strictEqual(s.pending.length, 1);

      s.resolve(ConfidentialBalances, "failed");
      assert.strictEqual(s.model.reveal, "failed");
    })
  );

  it.effect("hides the balances, ending a reveal still running", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CompactPage, props);
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given(
          {
            now: null,
            reveal: "revealing",
            detailsOpen: true,
            earnedInfoOpen: false,
          },
          given
        )
        .keepPending("prices")
        .keepPending("rewardsSummary")
        .send(PositionDetailsMessage.PressedHide())
        .expectExact(ConfidentialBalances);
      assert.strictEqual(s.model.reveal, "idle");
      assert.deepInclude(s.pending[0]?.command.args, { reveal: null });

      s.resolve(ConfidentialBalances, "hidden");
      assert.strictEqual(s.model.reveal, "idle");
    })
  );

  it.effect("closes and opens the Details card and the earned tip", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CompactPage, props);
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given(
          {
            now: null,
            reveal: "idle",
            detailsOpen: true,
            earnedInfoOpen: false,
          },
          given
        )
        .keepPending("prices")
        .keepPending("rewardsSummary")
        .send(PositionDetailsMessage.ToggledDetails({ open: false }))
        .send(PositionDetailsMessage.ToggledEarnedInfo({ open: true }));
      assert.strictEqual(s.model.detailsOpen, false);
      assert.strictEqual(s.model.earnedInfoOpen, true);
    })
  );
});
