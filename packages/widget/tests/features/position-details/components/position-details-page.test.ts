import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Collapsible } from "effect/ui/kit";
import { Locator, Story } from "effect/ui/testing";

import {
  EarnBalance,
  EarnPosition,
} from "../../../../src/domain/earn/balance.ts";
import { WalletAddress } from "../../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../../src/domain/portfolio/positions.ts";
import { ConfidentialBalances } from "../../../../src/features/portfolio/views.ts";
import { PositionDetailsPageNoDeps as CompactPage } from "../../../../src/features/position-details/components/compact/position-details-page.ts";
import { PositionDetailsPageNoDeps as DashboardPage } from "../../../../src/features/position-details/components/dashboard/position-details-page.ts";
import { PositionActions } from "../../../../src/features/position-details/components/position-actions.ts";
import {
  PositionDetailsMessage,
  positionDetailsPageInit,
  PresentYieldError,
  RetryPositionDetails,
} from "../../../../src/features/position-details/components/position-details-page.ts";
import { PositionDraftKey } from "../../../../src/features/position-details/components/position-draft-key.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { ApiRequestError } from "../../../../src/services/api/resource-sources.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";
import {
  earnPosition,
  positionYield,
} from "../../portfolio/components/positions-fixtures.ts";

const props = {
  integrationId: positionYield.id,
  balanceId: "default",
  selectValidator: null,
  flowActive: false,
} as const;
const offline = new ApiRequestError({
  cause: new Error("offline"),
  failure: { _tag: "Unreachable" },
  operation: "yield",
});

/** A position's page with a connected wallet whose other sources loaded. */
const page = (component: typeof DashboardPage) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(component, props);
    return s
      .shared(PositionDraftKey, null)
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, walletShare(connectedWallet()))
      .loaded("handles", new Map())
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .keepPending("rewardsSummary");
  });

const positionLost = `position-lost:"${props.integrationId}/default"`;
const pageView = `track-page:"Position details","${props.integrationId}"`;
const skeleton = Locator.testId("position-details-skeleton");
const summary = Locator.testId("position-summary");
const yieldHeading = HtmlLocator.role("heading", {
  name: positionYield.metadata.name,
});

describe("Compact position details page", () => {
  it.effect(
    "shows the position once it loads, without waiting for prices",
    () =>
      Effect.gen(function* () {
        const s = yield* page(CompactPage);
        s.expect(skeleton)
          .toExist()
          .loaded("opportunity", positionYield)
          .loaded("positions", walletPositions([earnPosition()]))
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

  it.effect("announces a reveal that failed", () =>
    Effect.gen(function* () {
      const s = yield* page(CompactPage);
      s.loaded("opportunity", positionYield)
        .loaded(
          "positions",
          walletPositions([earnPosition({ handle: `0x${"01".repeat(32)}` })])
        )
        .keepPending("prices")
        .click(HtmlLocator.role("button", { name: "Reveal balance" }))
        .expectExact(ConfidentialBalances)
        .resolve(ConfidentialBalances, "failed")
        .expect(HtmlLocator.role("alert"))
        .toHaveText("Could not reveal the balance. Try again.");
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
      s.loaded("positions", walletPositions([earnPosition()]))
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
        s.loaded("opportunity", positionYield).loaded(
          "positions",
          walletPositions([])
        );
        assert.include(s.subscriptions, positionLost);
        s.subscription(positionLost, PositionDetailsMessage.LostPosition())
          .expectExact(Router.Replace)
          .resolve(Router.Replace, "navigated");
      })
  );

  it.effect(
    "starts the actions afresh for another wallet owner, not for the same owner's refresh",
    () =>
      Effect.gen(function* () {
        const owner = connectedWallet();
        const actionsOf = (address: string) =>
          `position-actions:ethereum:${address.toLowerCase()}`;
        const s = yield* page(CompactPage);
        s.loaded("opportunity", positionYield)
          .loaded("positions", walletPositions([earnPosition()]))
          .keepPending("prices")
          .childEmit(PositionActions, actionsOf(owner.address), {
            _tag: "PressedReveal",
          })
          .expectExact(ConfidentialBalances)
          .resolve(ConfidentialBalances, "revealed")
          // The same owner, its additional addresses refreshed.
          .shared(
            WalletKey,
            walletShare({
              ...owner,
              address: WalletAddress.make(owner.address.toUpperCase()),
              additionalAddresses: { cosmosPubKey: "refreshed" },
            })
          )
          .keepPending("rewardsSummary")
          .childEmit(PositionActions, actionsOf(owner.address), {
            _tag: "PressedReveal",
          })
          .expectExact(ConfidentialBalances)
          .resolve(ConfidentialBalances, "revealed");
        const other = connectedWallet({
          address: "0x2222222222222222222222222222222222222222",
        });
        // The other owner holds the position too: its actions are new ones.
        s.shared(WalletKey, walletShare(other))
          .loaded("positions", walletPositions([earnPosition()]))
          .keepPending("prices")
          .keepPending("rewardsSummary")
          .childEmit(PositionActions, actionsOf(other.address), {
            _tag: "PressedReveal",
          })
          .expectExact(ConfidentialBalances)
          .resolve(ConfidentialBalances, "revealed");
        assert.throws(() =>
          s.childEmit(PositionActions, actionsOf(owner.address), {
            _tag: "PressedReveal",
          })
        );
      })
  );
});

describe("Dashboard position details page", () => {
  it.effect("shows the position in its details pane once it loads", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DashboardPage, props);
      s.shared(PositionDraftKey, null)
        .shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .loaded("handles", new Map())
        .loaded("providers", new Map())
        .loaded("campaigns", [])
        .keepPending("rewardsSummary")
        .loaded("opportunity", positionYield)
        // The Yield alone does not reveal the header before the position.
        .keepPending("positions")
        .expect(skeleton)
        .toExist()
        .expect(yieldHeading)
        .toBeAbsent()
        .expect(summary)
        .toBeAbsent()
        .loaded("positions", walletPositions([earnPosition()]))
        .keepPending("prices")
        .expect(skeleton)
        .toBeAbsent()
        .expect(yieldHeading)
        .toExist()
        .expect(summary)
        .toHaveText(/\$5\.00/);
    })
  );
});

describe.each<[string, typeof DashboardPage]>([
  ["Compact", CompactPage],
  ["Dashboard", DashboardPage],
])("%s page of a yield the API couldn't check", (_layout, component) => {
  const failed = Locator.testId("position-details-load-failed");
  const notUpToDate = Locator.testId("position-not-up-to-date");
  const retry = HtmlLocator.role("button", { name: "Try again" });

  it.effect("keeps the open position as last read and checks it again", () =>
    Effect.gen(function* () {
      const s = yield* page(component);
      s.loaded("opportunity", positionYield)
        .loaded("positions", walletPositions([earnPosition()]))
        .keepPending("prices")
        .expect(notUpToDate)
        .toBeAbsent()
        .loaded("positions", walletPositions([], { kept: [earnPosition()] }));
      assert.notInclude(s.subscriptions, positionLost);
      s.expect(summary)
        .toHaveText(/\$5\.00/)
        .expect(notUpToDate)
        .toExist()
        .click(retry)
        .expectExact(RetryPositionDetails)
        .resolve(RetryPositionDetails, Component.noop)
        .loaded("positions", walletPositions([]));
      // Read again without the position: it is gone for good.
      assert.include(s.subscriptions, positionLost);
    })
  );

  it.effect("shows the failure when it has no earlier position to show", () =>
    Effect.gen(function* () {
      const s = yield* page(component);
      s.loaded("opportunity", positionYield).loaded(
        "positions",
        walletPositions([], { unseen: [positionYield.id] })
      );
      assert.notInclude(s.subscriptions, positionLost);
      s.expect(failed)
        .toHaveText(/We couldn't check this position/)
        .click(retry)
        .expectExact(RetryPositionDetails)
        .resolve(RetryPositionDetails, Component.noop);
    })
  );
});

describe("Position details page logic", () => {
  const given = {
    opportunity: positionYield,
    positions: walletPositions([
      earnPosition({ handle: `0x${"01".repeat(32)}` }),
    ]),
    handles: new Map(),
    providers: new Map(),
    campaigns: [],
  };

  it.effect("reveals the hidden balances and reports a failed reveal", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CompactPage, props);
      s.shared(PositionDraftKey, null)
        .shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given({ ...positionDetailsPageInit(), reveal: "idle" }, given)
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
      s.shared(PositionDraftKey, null)
        .shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given({ ...positionDetailsPageInit(), reveal: "revealing" }, given)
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

  it.effect("opens and closes the page's cards and tips", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CompactPage, props);
      s.shared(PositionDraftKey, null)
        .shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare(connectedWallet()))
        .given({ ...positionDetailsPageInit(), reveal: "idle" }, given)
        .keepPending("prices")
        .keepPending("rewardsSummary")
        .send(PositionDetailsMessage.ToggledDetails({ open: false }))
        .send(PositionDetailsMessage.ToggledEarnedInfo({ open: true }));
      assert.strictEqual(s.model.detailsOpen, false);
      assert.strictEqual(s.model.earnedInfoOpen, true);

      // One facts tip at a time: closing one that is no longer open leaves
      // the open one.
      s.send(PositionDetailsMessage.ToggledFactTip({ id: "risk", open: true }))
        .send(PositionDetailsMessage.ToggledFactTip({ id: "tvl", open: true }))
        .send(
          PositionDetailsMessage.ToggledFactTip({ id: "risk", open: false })
        );
      assert.strictEqual(s.model.factTip, "tvl");

      s.send(
        PositionDetailsMessage.ToggledValidator({ key: "0xa", open: true })
      )
        .send(
          PositionDetailsMessage.ToggledValidator({ key: "0xb", open: true })
        )
        .send(
          PositionDetailsMessage.ToggledValidator({ key: "0xa", open: false })
        );
      assert.deepStrictEqual(s.model.openValidators, ["0xb"]);
    })
  );
});

describe("Position details sections", () => {
  /** A position staked with two validators, the first its header names. */
  const validatorPosition = Schema.decodeSync(EarnPosition)({
    balances: [
      yieldBalanceFixture({
        amount: "2",
        amountUsd: "5",
        token: positionYield.token,
        validators: [
          yieldApiValidatorFixture({ address: "0xa", name: "Validator A" }),
          yieldApiValidatorFixture({ address: "0xb", name: "Validator B" }),
        ],
      } as Partial<typeof EarnBalance.Encoded>),
    ],
    outputTokenBalance: null,
    yieldId: positionYield.id,
  });
  const validators = Locator.testId("position-validators");

  it.effect("heads the page with the Yield and its provider", () =>
    Effect.gen(function* () {
      const s = yield* page(CompactPage);
      s.loaded("opportunity", positionYield)
        .loaded("positions", walletPositions([earnPosition()]))
        .keepPending("prices")
        .expect(
          HtmlLocator.role("heading", { name: positionYield.metadata.name })
        )
        .toExist()
        .expect(Locator.text(`via ${positionYield.providerId}`))
        .toExist();
    })
  );

  it.effect("lists the Yield's facts after the Details, open at first", () =>
    Effect.gen(function* () {
      const s = yield* page(CompactPage);
      s.loaded("opportunity", positionYield)
        .loaded("positions", walletPositions([earnPosition()]))
        .keepPending("prices")
        .expect(Locator.testId("yield-facts"))
        .toExist()
        .expect(Locator.text(positionYield.metadata.description ?? ""))
        .toExist()
        .childEmit(Collapsible, "yield-facts", {
          _tag: "Toggled",
          open: false,
          reason: "trigger-press",
        })
        .expect(Locator.text(positionYield.metadata.description ?? ""))
        .toBeAbsent();
    })
  );

  it.effect(
    "shows each validator on its own card, its facts behind its header",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(CompactPage, {
          ...props,
          balanceId: "validators",
        });
        s.shared(PositionDraftKey, null)
          .shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, walletShare(connectedWallet()))
          .loaded("handles", new Map())
          .loaded("providers", new Map())
          .loaded("campaigns", [])
          .keepPending("rewardsSummary")
          .loaded("opportunity", positionYield)
          .loaded("positions", walletPositions([validatorPosition]))
          .keepPending("prices")
          .expect(validators)
          .toHaveText(/Staked via Validator A.*Staked via Validator B/)
          // The header names the first validator.
          .expect(Locator.text("via Validator A"))
          .toExist()
          .expect(Locator.text("Address"))
          .toBeAbsent()
          .childEmit(Collapsible, "0xb", {
            _tag: "Toggled",
            open: true,
            reason: "trigger-press",
          })
          .expect(Locator.text("Address"))
          .toExist();
      })
  );

  it.effect("names the mark of a preferred validator", () =>
    Effect.gen(function* () {
      const s = yield* page(CompactPage);
      const validator = yieldApiValidatorFixture({
        address: "0xa",
        name: "Validator A",
        preferred: true,
      });
      s.props({ ...props, balanceId: BalanceDataKey.make("validator::0xa") })
        .loaded("opportunity", positionYield)
        .loaded(
          "positions",
          walletPositions([
            Schema.decodeSync(EarnPosition)({
              balances: [
                yieldBalanceFixture({ token: positionYield.token, validator }),
              ],
              outputTokenBalance: null,
              yieldId: positionYield.id,
            }),
          ])
        )
        .keepPending("prices")
        .expect(HtmlLocator.role("img", { name: "Preferred" }))
        .toExist();
    })
  );

  it.effect("splits a rate with a campaign part in the Details", () =>
    Effect.gen(function* () {
      const campaignYield = yieldApiYieldFixture({
        id: positionYield.id,
        rewardRate: {
          rateType: "APY",
          total: 0.08,
          components: [
            {
              rate: 0.05,
              rateType: "APY",
              token: positionYield.token,
              yieldSource: "staking",
            },
            {
              rate: 0.03,
              rateType: "APY",
              token: positionYield.token,
              yieldSource: "campaign_incentive",
            },
          ],
        },
      });
      const s = yield* page(CompactPage);
      s.loaded("opportunity", campaignYield)
        .loaded("positions", walletPositions([earnPosition()]))
        .keepPending("prices")
        .expect(Locator.testId("reward-rate-breakdown__total"))
        .toHaveText(/Up to 8\.00%/);
    })
  );
});
