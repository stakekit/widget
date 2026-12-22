import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import { PositionsPageNoDeps } from "../../../../src/features/portfolio/components/compact/positions-page.ts";
import { ManagePageNoDeps } from "../../../../src/features/portfolio/components/dashboard/manage-page.ts";
import {
  PositionsPageMessage,
  RetryPositions,
} from "../../../../src/features/portfolio/components/positions-page.ts";
import { ConfidentialBalances } from "../../../../src/features/portfolio/components/reveal-balances.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { ApiRequestError } from "../../../../src/services/api/resource-sources.ts";
import type { HostInput } from "../../../../src/services/config/host-configuration.ts";
import { disconnectedNormalizedWalletState } from "../../../../src/services/wallet/wallet-state.ts";
import {
  makeBorrowAccountSnapshot,
  makeBorrowIntegration,
  makeBorrowMarket,
} from "../../../fixtures/borrow.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import { earnPosition, positionYield } from "./positions-fixtures.ts";

const yields = { items: [positionYield], missingYieldIds: [] };
const offline = new ApiRequestError({
  cause: new Error("offline"),
  failure: { _tag: "Unreachable" },
  operation: "positions",
});

/** A Manage page with a connected wallet whose other sources loaded. */
const page = (
  // Both pages share one definition, so one type.
  component: typeof PositionsPageNoDeps,
  host?: HostInput
) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(component, {});
    return s
      .shared(WidgetInstanceKey, yield* instanceShare(host))
      .shared(WalletKey, walletShare(connectedWallet()))
      .loaded("handles", new Map())
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("campaignRewards", { items: [] });
  });

const summary = Locator.testId("positions__summary");
const skeleton = Locator.testId("positions-skeleton");
const positionLink = HtmlLocator.role("link", {
  name: new RegExp(positionYield.metadata.name),
});

describe("Compact positions page", () => {
  it.effect("asks for a wallet, with no summary, while none is connected", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PositionsPageNoDeps, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(disconnectedNormalizedWalletState))
        .keepPending("handles")
        .keepPending("providers")
        .keepPending("campaigns")
        .keepPending("yields")
        .expect(summary)
        .toBeAbsent()
        .expect(skeleton)
        .toBeAbsent();
    })
  );

  it.effect("sums up and lists the positions once they load", () =>
    Effect.gen(function* () {
      const s = yield* page(PositionsPageNoDeps);
      s.expect(skeleton)
        .toExist()
        .loaded("positions", walletPositions([earnPosition()]))
        .loaded("yields", yields)
        .expect(skeleton)
        .toBeAbsent()
        .expect(summary)
        .toHaveText(/\$5\.00/)
        .expect(positionLink)
        .toExist();
    })
  );

  it.effect(
    "holds the rows until their Yields load, then keeps them through a refetch",
    () =>
      Effect.gen(function* () {
        const s = yield* page(PositionsPageNoDeps);
        s.loaded("positions", walletPositions([earnPosition()]))
          .keepPending("yields")
          // No row shows on its own stand-in before the others.
          .expect(skeleton)
          .toExist()
          .expect(positionLink)
          .toBeAbsent()
          .loaded("yields", yields)
          .expect(positionLink)
          .toExist()
          .loaded("positions", walletPositions([earnPosition()]), {
            waiting: true,
          })
          .loaded("yields", yields, { waiting: true })
          .expect(skeleton)
          .toBeAbsent()
          .expect(summary)
          .toHaveText(/\$5\.00/)
          .expect(positionLink)
          .toExist();
      })
  );

  it.effect("leads an empty wallet to Earn", () =>
    Effect.gen(function* () {
      const s = yield* page(PositionsPageNoDeps);
      s.loaded("positions", walletPositions([]))
        .loaded("yields", { items: [], missingYieldIds: [] })
        .expect(Locator.testId("positions-empty"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Start earning" }))
        .expectExact(Router.Push)
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect("loads failed positions again", () =>
    Effect.gen(function* () {
      const s = yield* page(PositionsPageNoDeps);
      s.loadFailed("positions", offline)
        .loaded("yields", { items: [], missingYieldIds: [] })
        .expect(Locator.testId("positions-error"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(RetryPositions)
        .resolve(RetryPositions, Component.noop);
    })
  );

  it.effect("opens a position's page", () =>
    Effect.gen(function* () {
      const s = yield* page(PositionsPageNoDeps);
      s.loaded("positions", walletPositions([earnPosition()]))
        .loaded("yields", yields)
        .click(positionLink)
        .emitted({
          _tag: "OpenedPosition",
          visit: { anchor: null, order: [`earn:${positionYield.id}:default`] },
        })
        .expectExact(Router.Push)
        .resolve(Router.Push, "navigated");
    })
  );
});

describe("Dashboard Manage page", () => {
  it.effect(
    "lets a user open Borrow positions before Earn metadata arrives",
    () =>
      Effect.gen(function* () {
        const s = yield* page(ManagePageNoDeps, {
          apiKey: "key",
          layout: "dashboard",
          borrowEnabled: true,
        });
        s.loaded("positions", walletPositions([earnPosition()]))
          .keepPending("yields")
          .loaded("positionMarkets", [makeBorrowMarket()])
          .loaded("positionData", [
            {
              integration: makeBorrowIntegration(),
              position: makeBorrowAccountSnapshot(),
            },
          ])
          .expect(HtmlLocator.role("link", { name: /USDC/ }))
          .toExist()
          .expect(positionLink)
          .toBeAbsent()
          .loaded("yields", yields)
          .expect(positionLink)
          .toExist();
      })
  );

  it.effect("titles the list and counts its active positions", () =>
    Effect.gen(function* () {
      const s = yield* page(ManagePageNoDeps);
      s.loaded("positions", walletPositions([earnPosition()]))
        .loaded("yields", yields)
        .expect(HtmlLocator.role("heading", { name: "My positions" }))
        .toExist()
        .expect(Locator.text("1 active"))
        .toExist()
        .expect(positionLink)
        .toExist();
    })
  );

  it.effect("keeps the positions over a failed refetch and flags it", () =>
    Effect.gen(function* () {
      const s = yield* page(ManagePageNoDeps);
      s.loaded("positions", walletPositions([earnPosition()]))
        .loaded("yields", yields)
        .loadFailed("positions", offline)
        .expect(Locator.testId("positions-partial-error"))
        .toExist()
        .expect(positionLink)
        .toExist();
    })
  );
});

describe("Positions page logic", () => {
  it.effect("reveals the hidden balances and reports a failed reveal", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(PositionsPageNoDeps, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given(
          { now: null, reveal: "idle" },
          {
            positions: walletPositions([earnPosition()]),
            handles: new Map(),
            providers: new Map(),
            campaigns: [],
            campaignRewards: { items: [] },
            yields,
          }
        )
        .send(PositionsPageMessage.PressedReveal())
        .expectExact(ConfidentialBalances);
      assert.strictEqual(s.model.reveal, "revealing");

      // A second press waits for the reveal under way.
      s.send(PositionsPageMessage.PressedReveal());
      assert.strictEqual(s.pending.length, 1);

      s.resolve(ConfidentialBalances, "failed");
      assert.strictEqual(s.model.reveal, "failed");
    })
  );

  it.effect("hides the balances, ending a reveal still running", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(PositionsPageNoDeps, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given(
          { now: null, reveal: "revealing" },
          {
            positions: walletPositions([earnPosition()]),
            handles: new Map(),
            providers: new Map(),
            campaigns: [],
            campaignRewards: { items: [] },
            yields,
          }
        )
        .send(PositionsPageMessage.PressedHide())
        .expectExact(ConfidentialBalances);
      assert.strictEqual(s.model.reveal, "idle");
      assert.deepInclude(s.pending[0]?.command.args, { reveal: null });

      s.resolve(ConfidentialBalances, "hidden");
      assert.strictEqual(s.model.reveal, "idle");
    })
  );

  it.effect("loads Borrow's sources again only where Borrow is on", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(PositionsPageNoDeps, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given(
          { now: null, reveal: "idle" },
          {
            handles: new Map(),
            providers: new Map(),
            campaigns: [],
            campaignRewards: { items: [] },
            yields,
          }
        )
        .keepPending("positions")
        .send(PositionsPageMessage.PressedRetry())
        .expectExact(RetryPositions);
      assert.deepInclude(s.pending[0]?.command.args, { borrow: false });
      s.resolve(RetryPositions, Component.noop);
    })
  );
});
