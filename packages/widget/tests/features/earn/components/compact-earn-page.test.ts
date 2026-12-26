import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { EarnEntryKey } from "../../../../src/features/earn/components/earn-entry-key.ts";
import { EarnPageMessage as Msg } from "../../../../src/features/earn/components/earn-message.ts";
import {
  EarnPageEvents,
  EarnPageNoDeps as Page,
} from "../../../../src/features/earn/components/earn-page.ts";
import { RetryEarn } from "../../../../src/features/earn/components/earn-reconciliation.ts";
import type { EarnEntryState } from "../../../../src/features/earn/model/earn-selection/entry-state.ts";
import { MountAnimationKey } from "../../../../src/features/mount-animation/index.ts";
import { TrackEvent } from "../../../../src/features/tracking/views.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { unreachable } from "../../../support/queries.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

/** The Compact Layout's arrangement: every control in one column. */
const stacked = { arrangement: "stacked", category: null } as const;

const ethStaking = yieldApiYieldFixture({
  rewardRate: { components: [], rateType: "APY", total: 0.05 },
});
const ethLending = yieldApiYieldFixture({
  id: "ethereum-eth-lending",
  rewardRate: { components: [], rateType: "APY", total: 0.03 },
  mechanics: { ...yieldApiYieldDtoFixture().mechanics, type: "lending" },
});

/** A yield that stakes with one validator, or with several. */
const validatorYield = (field: "validatorAddress" | "validatorAddresses") =>
  yieldApiYieldFixture({
    id: `ethereum-eth-${field}`,
    rewardRate: { components: [], rateType: "APY", total: 0.04 },
    mechanics: {
      ...yieldApiYieldDtoFixture().mechanics,
      requiresValidatorSelection: true,
      arguments: {
        enter: {
          fields: [
            {
              name: field,
              type: "string",
              label: "Validator",
              required: true,
              ...(field === "validatorAddresses" ? { isArray: true } : {}),
            },
          ],
        },
        exit: { fields: [] },
      },
    },
  });

const validator = (address: string, name: string) =>
  Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({ address, name, preferred: true })
  );

const catalogOf = (...yields: ReadonlyArray<typeof ethStaking>) => [
  { token: ethStaking.token, availableYields: yields.map((item) => item.id) },
];

/** The page reported that a sheet opened. */
const opened = (
  event: "Select yield modal opened" | "Select validator modal opened"
) => TrackEvent.make({ detail: { event, properties: {} } });

const percent = Locator.testId("estimated-reward__percent");
const pageView = `track-page:"Earn","null"`;

/**
 * The page with no wallet connected and its mount animation done, the
 * provider and campaign lists loaded.
 */
const scene = Effect.gen(function* () {
  const s = yield* HtmlScene.make(Page, stacked);
  return s
    .shared(WidgetInstanceKey, yield* instanceShare())
    .shared(WalletKey, walletShare())
    .shared(EarnEntryKey, null)
    .shared(MountAnimationKey, { finished: true, revealReady: true })
    .loaded("providers", new Map())
    .loaded("campaigns", [])
    .loaded("tokenOffers", []);
});

/** The scene with the ETH catalog and `yields` loaded. */
const loadedScene = (...yields: ReadonlyArray<typeof ethStaking>) =>
  Effect.map(scene, (s) =>
    s
      .loaded("tokenCatalog", catalogOf(...yields))
      .emitted(EarnPageEvents.TokensReady())
      .loaded("tokenYields", { items: yields, missingYieldIds: [] })
      .pipe((loaded) =>
        yields.length === 0 ? loaded : loaded.keepPending("entryPrices")
      )
  );

/** The entry the page last sent its owner, acknowledged. */
const sentEntry = (s: {
  readonly current: { readonly sent: ReadonlyArray<Component.Send> };
  sent: (provider: typeof EarnEntryKey, message: never) => unknown;
}): EarnEntryState => {
  const send = s.current.sent[0];
  if (send === undefined) throw new Error("The page sent nothing");
  const { entry } = send.message as { readonly entry: EarnEntryState };
  s.sent(EarnEntryKey, send.message as never);
  return entry;
};

describe("Compact Earn page", () => {
  it.effect("stands in a skeleton until the mount animation is done", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      s.shared(MountAnimationKey, { finished: false, revealReady: false })
        .expect(Locator.testId("earn-mount-skeleton"))
        .toExist()
        .shared(MountAnimationKey, { finished: true, revealReady: true })
        .expect(Locator.testId("earn-mount-skeleton"))
        .toBeAbsent()
        .keepPending("tokenCatalog");
    })
  );

  it.effect(
    "shows the token's yield and asks for a wallet once the catalog loads",
    () =>
      Effect.gen(function* () {
        const s = yield* scene;
        s.expect(percent).toBeAbsent();
        s.loaded("tokenCatalog", catalogOf(ethStaking))
          .emitted(EarnPageEvents.TokensReady())
          .loaded("tokenYields", { items: [ethStaking], missingYieldIds: [] })
          .keepPending("entryPrices")
          .expect(percent)
          .toHaveText(/5\.00%/)
          .expect(Locator.testId("select-token"))
          .toHaveText(/ETH/)
          .expect(Locator.text("Earn"))
          .toExist();
      })
  );

  it.effect("shows the amount only once its yield can show beside it", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      const amount = Locator.testId("stake-token-section");
      s.loaded("tokenCatalog", catalogOf(ethStaking))
        .emitted(EarnPageEvents.TokensReady())
        .expect(amount)
        .toBeAbsent()
        .loaded("tokenYields", { items: [ethStaking], missingYieldIds: [] })
        .keepPending("entryPrices")
        .expect(amount)
        .toExist()
        .expect(percent)
        .toHaveText(/5\.00%/);
    })
  );

  it.effect("reports its page view", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      assert.include(s.subscriptions, pageView);
      s.keepPending("tokenCatalog");
    })
  );

  it.effect("says so when the token has no yield", () =>
    Effect.gen(function* () {
      const s = yield* loadedScene();
      s.expect(Locator.text("No yield opportunities for this token"))
        .toExist()
        .expect(Locator.text("Amount", { exact: true }))
        .toExist();
    })
  );

  it.effect("shows its load failure in place, and loads again", () =>
    Effect.gen(function* () {
      const s = yield* scene;
      s.loadFailed("tokenCatalog", unreachable("earn-token-catalog"))
        .expect(Locator.testId("earn-load-failed"))
        .toHaveText(/Couldn't load yields/)
        .click(HtmlLocator.role("button", { name: "Try again" }))
        .expectExact(RetryEarn)
        .resolve(RetryEarn, Component.noop);
    })
  );

  it.effect("opens the yield sheet from the yield's pill", () =>
    Effect.gen(function* () {
      const s = yield* loadedScene(ethStaking, ethLending);
      s.click(Locator.testId("select-opportunity"))
        .expectExact(opened("Select yield modal opened"))
        .resolve(TrackEvent, Component.noop);
    })
  );
});

describe("Compact Earn page validators", () => {
  const single = validatorYield("validatorAddress");
  const several = validatorYield("validatorAddresses");

  it.effect("asks for a validator while none is chosen", () =>
    Effect.gen(function* () {
      const s = yield* loadedScene(single);
      s.loaded("preferredValidators", [])
        .loaded("directoryValidators", [
          { yieldId: single.id, items: [], next: null },
        ])
        .expect(Locator.text("Select validator"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Change" }))
        .expectExact(opened("Select validator modal opened"))
        .resolve(TrackEvent, Component.noop);
    })
  );

  it.effect("lists the chosen validators to earn with, and adds more", () =>
    Effect.gen(function* () {
      const s = yield* loadedScene(several);
      s.loaded("preferredValidators", [validator("0xa", "Validator A")])
        .loaded("directoryValidators", [
          { yieldId: several.id, items: [], next: null },
        ])
        .expect(Locator.text("Earn with"))
        .toExist()
        .expect(Locator.text("Validator A"))
        .toExist()
        .click(Locator.testId("select-validator-plus"))
        .expectExact(opened("Select validator modal opened"))
        .resolve(TrackEvent, Component.noop);
    })
  );
});

describe("Compact Earn page logic", () => {
  /** The page in a Story, the ETH catalog and `yields` loaded. */
  const story = (...yields: ReadonlyArray<typeof ethStaking>) =>
    Effect.gen(function* () {
      const s = yield* Story.make(Page, stacked);
      return s
        .shared(WidgetInstanceKey, yield* instanceShare())
        .shared(WalletKey, walletShare())
        .shared(EarnEntryKey, null)
        .shared(MountAnimationKey, { finished: true, revealReady: true })
        .loaded("providers", new Map())
        .loaded("campaigns", [])
        .loaded("tokenOffers", [])
        .loaded("tokenCatalog", catalogOf(...yields))
        .emitted(EarnPageEvents.TokensReady())
        .loaded("tokenYields", { items: yields, missingYieldIds: [] })
        .keepPending("entryPrices");
    });

  it.effect("gives a typed amount to the entry owner", () =>
    Effect.gen(function* () {
      const s = yield* story(ethStaking);
      s.send(Msg.ChangedAmount({ value: "1.5" }));
      assert.strictEqual(sentEntry(s).entered.stakeAmount, "1.5");
    })
  );

  it.effect("takes a category asked for, whatever it has listed", () =>
    Effect.gen(function* () {
      const s = yield* story(ethStaking);
      s.send(Msg.RequestedCategory({ category: "rwa" })).emitted(
        EarnPageEvents.TookCategory({ category: "rwa" })
      );
      assert.strictEqual(sentEntry(s).chosen?.category, "rwa");
    })
  );

  it.effect("chooses a yield from its sheet and closes it", () =>
    Effect.gen(function* () {
      const s = yield* story(ethStaking, ethLending);
      s.send(Msg.OpenedSheet({ sheet: "yield" }))
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop)
        .send(Msg.SelectedYield({ id: ethLending.id }));
      assert.strictEqual(sentEntry(s).chosen?.yieldId, ethLending.id);
      assert.isNull(s.model.sheet);
    })
  );

  it.effect(
    "has the entry owner clear a choice the Earn Catalog no longer offers",
    () =>
      Effect.gen(function* () {
        const s = yield* story(ethStaking, ethLending);
        s.send(Msg.SelectedYield({ id: ethLending.id }));
        s.shared(EarnEntryKey, sentEntry(s)).send(
          Msg.ChangedAmount({ value: "1.5" })
        );
        s.shared(EarnEntryKey, sentEntry(s)).loaded(
          "tokenCatalog",
          catalogOf(ethStaking)
        );

        const cleared = sentEntry(s);
        assert.isNull(cleared.chosen);
        assert.strictEqual(cleared.entered.stakeAmount, "");
        s.shared(EarnEntryKey, cleared).loaded("tokenYields", {
          items: [ethStaking],
          missingYieldIds: [],
        });
      })
  );

  it.effect("sorts the yields, closing the sort's list", () =>
    Effect.gen(function* () {
      const s = yield* story(ethStaking);
      s.send(Msg.ChangedSortOpen({ open: true }));
      assert.isTrue(s.model.sortOpen);
      s.send(Msg.ChangedSort({ sort: "risk" }));
      assert.strictEqual(sentEntry(s).sort, "risk");
      assert.isFalse(s.model.sortOpen);
    })
  );

  it.effect("closes a sheet's sort list with it", () =>
    Effect.gen(function* () {
      const s = yield* story(ethStaking);
      s.send(Msg.OpenedSheet({ sheet: "token" }))
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop)
        .send(Msg.ChangedSortOpen({ open: true }))
        .send(Msg.ClosedSheet());
      assert.isNull(s.model.sheet);
      assert.isFalse(s.model.sortOpen);
    })
  );

  it.effect("forgets that all validators were asked for as they close", () =>
    Effect.gen(function* () {
      const s = yield* story(ethStaking);
      s.send(Msg.OpenedSheet({ sheet: "validator" }))
        .resolve(TrackEvent, Component.noop)
        .send(Msg.PressedViewAllValidators())
        .resolve(TrackEvent, Component.noop)
        .send(Msg.ClosedSheet())
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
      assert.isNull(s.model.sheet);
      assert.isFalse(s.model.validatorsViewMore);
    })
  );

  it.effect("toggles the balance's precision and the risk tip", () =>
    Effect.gen(function* () {
      const s = yield* story(ethStaking);
      s.send(Msg.ToggledBalancePrecision()).send(
        Msg.ChangedRiskTip({ open: true })
      );
      assert.isTrue(s.model.balanceExpanded);
      assert.isTrue(s.model.riskTipOpen);
    })
  );

  it.effect(
    "marks the entry's errors when it is submitted over the balance",
    () =>
      Effect.gen(function* () {
        const wallet = walletShare(connectedWallet());
        const s = yield* Story.make(Page, stacked);
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .shared(WalletKey, wallet)
          .shared(EarnEntryKey, null)
          .shared(MountAnimationKey, { finished: true, revealReady: true })
          .loaded("providers", new Map())
          .loaded("campaigns", [])
          .loaded("positions", walletPositions([]))
          .loaded("balances", [])
          .loaded("tokenOffers", [])
          .loaded("tokenCatalog", catalogOf(ethStaking))
          .emitted(EarnPageEvents.TokensReady())
          .loaded("tokenYields", { items: [ethStaking], missingYieldIds: [] })
          .keepPending("entryPrices")
          .send(Msg.ChangedAmount({ value: "1" }));
        const typed = sentEntry(s);
        s.shared(EarnEntryKey, typed);
        assert.isNull(s.model.submittedValidationKey);

        s.send(Msg.PressedCta());
        assert.isNotNull(s.model.submittedValidationKey);
      })
  );

  it.effect("keeps the presentation clock", () =>
    Effect.gen(function* () {
      const s = yield* story(ethStaking);
      assert.include(s.subscriptions, "presentation-clock");
    })
  );
});
