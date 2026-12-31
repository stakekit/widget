import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";
import { base, mainnet } from "viem/chains";

import {
  decodeTokenId,
  MarketId,
} from "../../../../../src/domain/borrow/ids.ts";
import { TokenBalancesResponse } from "../../../../../src/domain/finance/models.ts";
import { WalletAddress } from "../../../../../src/domain/identity/identifiers.ts";
import { ChangedBorrowForm } from "../../../../../src/features/borrow/borrow-entry/components/borrow-entry-key.ts";
import { BorrowEntryKey } from "../../../../../src/features/borrow/borrow-entry/components/borrow-entry-key.ts";
import {
  BorrowEntryPageNoDeps,
  BorrowPageEvents,
  BorrowPageMessage,
  RetryBorrowCatalog,
  RetryBorrowRead,
} from "../../../../../src/features/borrow/borrow-entry/components/borrow-page.ts";
import type { BorrowFormState } from "../../../../../src/features/borrow/borrow-entry/model/borrow-form.ts";
import { TrackEvent } from "../../../../../src/features/tracking/views.ts";
import { WalletKey } from "../../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../../src/features/widget-instance/index.ts";
import { ApiRequestError } from "../../../../../src/services/api/resource-sources.ts";
import { disconnectedNormalizedWalletState } from "../../../../../src/services/wallet/wallet-state.ts";
import {
  borrowMarkets,
  makeBorrowCollateralTokenDto,
  makeBorrowIntegration,
  makeBorrowMarket,
  wethTokenAddress,
  readBorrowAccount,
  emptyBorrowAccount,
  borrowIntegrations,
} from "../../../../fixtures/borrow.ts";
import { instanceShare } from "../../../../support/instance-share.ts";
import { connectedWallet, walletShare } from "../../../../support/wallet.ts";

const owner = {
  address: Schema.decodeSync(WalletAddress)(
    "0x1111111111111111111111111111111111111111"
  ),
  network: "ethereum" as const,
};

const market = makeBorrowMarket();
const otherMarket = makeBorrowMarket({ id: "aave-v3-ethereum-dai" });
const integration = makeBorrowIntegration();
const weth = decodeTokenId(market.collateralTokens[0]!.token);
const balances = Schema.decodeSync(TokenBalancesResponse)([
  {
    amount: "2",
    availableYields: [],
    token: {
      address: wethTokenAddress,
      decimals: 18,
      name: "Wrapped Ether",
      network: "ethereum",
      symbol: "WETH",
    },
  },
]);

const formWith = (
  intent: Partial<BorrowFormState["intent"]>,
  catalogResetNotice = false
): BorrowFormState => ({
  owner,
  intent: {
    borrowAmount: "0",
    collateralAmount: "0",
    selectedCollateralTokenId: null,
    selectedMarketId: null,
    ...intent,
  },
  catalogResetNotice,
});

const borrowHost = {
  apiKey: "key",
  borrowEnabled: true,
  layout: "dashboard",
} as const;

const connected = walletShare(connectedWallet());

/** The page for a wallet on Ethereum with Borrow on, its reads loaded. */
const page = (form: BorrowFormState | null = null) =>
  Effect.gen(function* () {
    const s = yield* Story.make(BorrowEntryPageNoDeps, { flow: null });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
      .shared(WalletKey, connected)
      .shared(BorrowEntryKey, { form })
      .loaded("integrations", borrowIntegrations(integration))
      .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
      .loaded("positionMarkets", borrowMarkets(market, otherMarket))
      .loaded("tokenBalances", balances)
      .loaded("markets", borrowMarkets(market, otherMarket))
      .emitted(BorrowPageEvents.MarketsReady());
  });

describe("BorrowEntryPage", () => {
  it.effect(
    "pins the market and collateral it shows once an amount is typed",
    () =>
      Effect.gen(function* () {
        const s = yield* page();
        s.send(BorrowPageMessage.ChangedBorrowAmount({ amount: "25" })).sent(
          BorrowEntryKey,
          ChangedBorrowForm.make({
            form: formWith({
              borrowAmount: "25",
              selectedCollateralTokenId: weth,
              selectedMarketId: market.id,
            }),
          })
        );
      })
  );

  it.effect("chooses a market, tracks it and closes its sheet", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(BorrowPageMessage.OpenedSheet({ sheet: "market" }));
      assert.strictEqual(s.model.sheet, "market");

      s.send(BorrowPageMessage.ChangedSheetQuery({ query: "dai" }))
        .send(BorrowPageMessage.ChoseMarket({ marketId: otherMarket.id }))
        .sent(
          BorrowEntryKey,
          ChangedBorrowForm.make({
            form: formWith({ selectedMarketId: otherMarket.id }),
          })
        )
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
      assert.isNull(s.model.sheet);
      assert.strictEqual(s.model.query, "");
    })
  );

  it.effect("keeps the default market it shows once the user chooses it", () =>
    Effect.gen(function* () {
      const amounts = { borrowAmount: "25", collateralAmount: "1" };
      const s = yield* page(formWith(amounts));
      s.send(BorrowPageMessage.OpenedSheet({ sheet: "market" }))
        .send(BorrowPageMessage.ChoseMarket({ marketId: market.id }))
        .sent(
          BorrowEntryKey,
          ChangedBorrowForm.make({
            // Its collateral wasn't chosen, so it still follows the balances.
            form: formWith({ ...amounts, selectedMarketId: market.id }),
          })
        )
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
      assert.isNull(s.model.sheet);
    })
  );

  it.effect(
    "keeps the default collateral it shows once the user chooses it",
    () =>
      Effect.gen(function* () {
        const amounts = { borrowAmount: "25", collateralAmount: "1" };
        const s = yield* page(formWith(amounts));
        s.send(BorrowPageMessage.OpenedSheet({ sheet: "collateral" }))
          .send(BorrowPageMessage.ChoseCollateral({ tokenId: weth }))
          .sent(
            BorrowEntryKey,
            ChangedBorrowForm.make({
              form: formWith({
                ...amounts,
                selectedCollateralTokenId: weth,
                selectedMarketId: market.id,
              }),
            })
          )
          .expectExact(TrackEvent)
          .resolve(TrackEvent, Component.noop);
        assert.isNull(s.model.sheet);
      })
  );

  it.effect(
    "only closes the sheet when the chosen market or collateral is chosen again",
    () =>
      Effect.gen(function* () {
        const s = yield* page(
          formWith({
            borrowAmount: "25",
            collateralAmount: "1",
            selectedCollateralTokenId: weth,
            selectedMarketId: market.id,
          })
        );
        // The story fails on a change to the entry's owner it isn't told of.
        s.send(BorrowPageMessage.OpenedSheet({ sheet: "market" }))
          .send(BorrowPageMessage.ChoseMarket({ marketId: market.id }))
          .expectNone();
        assert.isNull(s.model.sheet);

        s.send(BorrowPageMessage.OpenedSheet({ sheet: "collateral" }))
          .send(BorrowPageMessage.ChoseCollateral({ tokenId: weth }))
          .expectNone();
        assert.isNull(s.model.sheet);
      })
  );

  it.effect("fills the collateral with the wallet's balance on Max", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(BorrowPageMessage.PressedCollateralMax())
        .sent(
          BorrowEntryKey,
          ChangedBorrowForm.make({
            form: formWith({
              collateralAmount: "2",
              selectedCollateralTokenId: weth,
              selectedMarketId: market.id,
            }),
          })
        )
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
    })
  );

  it.effect(
    "starts the form over, with a notice, when the catalog drops its market",
    () =>
      Effect.gen(function* () {
        const s = yield* page(
          formWith({
            borrowAmount: "25",
            selectedMarketId: MarketId.make("dropped-market"),
          })
        );
        s.sent(
          BorrowEntryKey,
          ChangedBorrowForm.make({ form: formWith({}, true) })
        );
      })
  );

  it.effect("loads the catalog again after it failed", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(BorrowPageMessage.PressedRetryCatalog())
        .expectExact(
          RetryBorrowCatalog.make({ network: "ethereum", scope: "all" })
        )
        .resolve(RetryBorrowCatalog, Component.noop);
    })
  );

  it.effect("keeps which details sections the user closed", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(
        BorrowPageMessage.ToggledDetails({ section: "stats", open: false })
      ).send(BorrowPageMessage.ToggledBalance());
      assert.deepStrictEqual(s.model.closedSections, ["stats"]);
      assert.isTrue(s.model.balanceExpanded);

      s.send(
        BorrowPageMessage.ToggledDetails({ section: "stats", open: true })
      );
      assert.deepStrictEqual(s.model.closedSections, []);
    })
  );
});

describe("BorrowEntryPage Review", () => {
  const ready = formWith({
    borrowAmount: "25",
    collateralAmount: "1",
    selectedCollateralTokenId: weth,
    selectedMarketId: market.id,
  });

  it.effect(
    "opens Review of the form's borrow with its market, and tracks it",
    () =>
      Effect.gen(function* () {
        const s = yield* page(ready);
        s.send(BorrowPageMessage.PressedReview())
          .expectExact(Router.Push, TrackEvent)
          .check(({ pending }) => {
            const push = pending.find(
              (entry) => entry.command.name === Router.Push.key
            );
            assert.isDefined(push);
            const { route } = push.command.args as {
              route: {
                _tag: string;
                search: {
                  intake?: {
                    review: { command: { action: string } };
                    details: { market: { id: string } };
                  };
                };
              };
            };
            assert.strictEqual(route._tag, "BorrowReview");
            // The API's borrow supplies the collateral with it.
            assert.strictEqual(
              route.search.intake?.review.command.action,
              "borrow"
            );
            assert.strictEqual(
              route.search.intake?.details.market.id,
              market.id
            );
          })
          .resolve(Router.Push, "navigated")
          .resolve(TrackEvent, Component.noop);
      })
  );

  it.effect("opens no Review before the form is ready", () =>
    Effect.gen(function* () {
      const s = yield* page();
      s.send(BorrowPageMessage.PressedReview()).expectNone();
    })
  );
});

describe("BorrowEntryPage view", () => {
  it.effect(
    "explains each missing prerequisite without reporting an unknown balance as zero",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
        s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
          .shared(WalletKey, connected)
          .shared(BorrowEntryKey, {
            form: formWith({
              selectedMarketId: market.id,
              borrowAmount: "25",
              collateralAmount: "1",
            }),
          })
          .loaded("integrations", borrowIntegrations(integration))
          .loaded("positionMarkets", borrowMarkets(market))
          .keepPending("positionData")
          .keepPending("tokenBalances")
          .loaded("markets", borrowMarkets(market))
          .emitted(BorrowPageEvents.MarketsReady())
          .expect(
            HtmlLocator.role("button", { name: "Checking your position…" })
          )
          .toBeDisabled()
          .expect(Locator.text("— WETH in wallet"))
          .toExist()
          .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
          .expect(
            HtmlLocator.role("button", { name: "Checking your balance…" })
          )
          .toBeDisabled()
          .loaded("tokenBalances", balances)
          .expect(HtmlLocator.role("button", { name: "Review borrow" }))
          .toBeDisabled(false);
      })
  );

  it.effect.each(["pool", "isolated"] as const)(
    "borrows on an integration that was read, not in a %s market of one that wasn't",
    (type) =>
      Effect.gen(function* () {
        const unread = makeBorrowIntegration({ id: "other", name: "Other" });
        const unreadMarket = makeBorrowMarket({
          id: "other-usdc",
          integrationId: unread.id,
          type,
        });
        const amounts = { borrowAmount: "25", collateralAmount: "1" };
        const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
        const markets = borrowMarkets(market, unreadMarket);
        const accounts = [
          readBorrowAccount(emptyBorrowAccount()),
          { _tag: "Unread" as const, integration: unread },
        ];
        const retry = HtmlLocator.role("button", { name: "Try again" });
        s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
          .shared(WalletKey, connected)
          .shared(BorrowEntryKey, {
            form: formWith({ selectedMarketId: market.id, ...amounts }),
          })
          .loaded("integrations", borrowIntegrations(integration, unread))
          .loaded("positionData", accounts)
          .loaded("positionMarkets", markets)
          .loaded("tokenBalances", balances)
          .loaded("markets", markets)
          .emitted(BorrowPageEvents.MarketsReady())
          .expect(HtmlLocator.role("button", { name: "Review borrow" }))
          .toBeDisabled(false)
          .expect(retry)
          .toBeAbsent()
          .shared(BorrowEntryKey, {
            form: formWith({ selectedMarketId: unreadMarket.id, ...amounts }),
          })
          .expect(
            HtmlLocator.role("button", { name: "Couldn't load your position" })
          )
          .toBeDisabled()
          .expect(retry)
          .toExist()
          .loaded("positionData", accounts, { waiting: true })
          .expect(
            HtmlLocator.role("button", { name: "Checking your position…" })
          )
          .toBeDisabled()
          .expect(retry)
          .toBeAbsent();
      })
  );

  it.effect(
    "marks the chosen integration's figures as last read, still open to Review, until a retry",
    () =>
      Effect.gen(function* () {
        const other = makeBorrowIntegration({ id: "other", name: "Other" });
        const otherMarket = makeBorrowMarket({
          id: "other-usdc",
          integrationId: other.id,
        });
        const amounts = { borrowAmount: "25", collateralAmount: "1" };
        const markets = borrowMarkets(market, otherMarket);
        const read = readBorrowAccount(emptyBorrowAccount());
        const otherRead = readBorrowAccount(
          emptyBorrowAccount({ integrationId: other.id }),
          other
        );
        const mark = Locator.testId("borrow-form-not-up-to-date");
        const review = HtmlLocator.role("button", { name: "Review borrow" });
        const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
        s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
          .shared(WalletKey, connected)
          .shared(BorrowEntryKey, {
            form: formWith({ selectedMarketId: market.id, ...amounts }),
          })
          .loaded("integrations", borrowIntegrations(integration, other))
          .loaded("positionData", [read, { ...otherRead, _tag: "Kept" }])
          .loaded("positionMarkets", markets)
          .loaded("tokenBalances", balances)
          .loaded("markets", markets)
          .emitted(BorrowPageEvents.MarketsReady())
          // Another integration's failure says nothing of this form.
          .expect(mark)
          .toBeAbsent()
          .loaded("positionData", [{ ...read, _tag: "Kept" }, otherRead])
          .expect(mark)
          .toHaveText(/Not up to date/)
          .expect(review)
          .toBeDisabled(false)
          .click(HtmlLocator.role("button", { name: "Try again" }))
          .expectExact(
            RetryBorrowRead.make({
              owner: owner,
              read: "position",
            })
          )
          .resolve(RetryBorrowRead, Component.noop)
          .loaded("positionData", [read, otherRead])
          .expect(mark)
          .toBeAbsent();
      })
  );

  it.effect(
    "keeps the last balance, Max and Review through a failed balance refresh",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
        s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
          .shared(WalletKey, connected)
          .shared(BorrowEntryKey, {
            form: formWith({
              selectedMarketId: market.id,
              borrowAmount: "25",
              collateralAmount: "1",
            }),
          })
          .loaded("integrations", borrowIntegrations(integration))
          .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
          .loaded("positionMarkets", borrowMarkets(market))
          .loaded("tokenBalances", balances)
          .loaded("markets", borrowMarkets(market))
          .emitted(BorrowPageEvents.MarketsReady())
          .loadFailed(
            "tokenBalances",
            new ApiRequestError({
              cause: new Error("offline"),
              failure: { _tag: "Unreachable" },
              operation: "token-balances",
            })
          )
          .expect(Locator.text("2 WETH in wallet"))
          .toExist()
          .expect(HtmlLocator.role("button", { name: "Max" }))
          .toExist()
          .expect(HtmlLocator.role("button", { name: "Review borrow" }))
          .toBeDisabled(false);
      })
  );

  it.effect("shows the form beside its market's details", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
      s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
        .shared(WalletKey, connected)
        .shared(BorrowEntryKey, {
          form: formWith(
            { selectedMarketId: market.id, collateralAmount: "3" },
            true
          ),
        })
        .loaded("integrations", borrowIntegrations(integration))
        .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
        .loaded("positionMarkets", borrowMarkets(market))
        .loaded("tokenBalances", balances)
        .loaded("markets", borrowMarkets(market))
        .emitted(BorrowPageEvents.MarketsReady())
        .expect(Locator.text("Borrow APY"))
        .toExist()
        .expect(Locator.text("Market stats"))
        .toExist()
        .expect(Locator.text("Amount exceeds wallet balance."))
        .toExist()
        .expect(Locator.text("Borrow form reset"))
        .toExist();
    })
  );

  it.effect("labels a first isolated borrow's figures as an estimate", () =>
    Effect.gen(function* () {
      const isolated = makeBorrowMarket({ type: "isolated" });
      const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
      s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
        .shared(WalletKey, connected)
        .shared(BorrowEntryKey, {
          form: formWith({
            selectedMarketId: isolated.id,
            borrowAmount: "1000",
            collateralAmount: "1",
          }),
        })
        .loaded("integrations", borrowIntegrations(integration))
        .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
        .loaded("positionMarkets", borrowMarkets(isolated))
        .loaded("tokenBalances", balances)
        .loaded("markets", borrowMarkets(isolated))
        .emitted(BorrowPageEvents.MarketsReady())
        .expect(
          Locator.text(
            "Estimated from market prices. The protocol may value this position differently."
          )
        )
        .toExist()
        // $2,000 at an 85% threshold behind $1,000.
        .expect(Locator.text("1.7"))
        .toExist();
    })
  );

  it.effect(
    "warns about an estimate past its limit and still offers Review",
    () =>
      Effect.gen(function* () {
        const isolated = makeBorrowMarket({ type: "isolated" });
        const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
        s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
          .shared(WalletKey, connected)
          .shared(BorrowEntryKey, {
            form: formWith({
              selectedMarketId: isolated.id,
              borrowAmount: "6000",
              collateralAmount: "1",
            }),
          })
          .loaded("integrations", borrowIntegrations(integration))
          .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
          .loaded("positionMarkets", borrowMarkets(isolated))
          .loaded("tokenBalances", balances)
          .loaded("markets", borrowMarkets(isolated))
          .emitted(BorrowPageEvents.MarketsReady())
          .expect(Locator.text("Collateral is too low for this borrow amount."))
          .toExist()
          .expect(HtmlLocator.role("button", { name: "Review borrow" }))
          .toBeDisabled(false);
      })
  );

  it.effect("keeps the typed amounts through a refetch of every read", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
      const borrowed = Locator.inside(
        Locator.testId("borrow-amount-section"),
        Locator.testId("number-input")
      );
      const drained = makeBorrowMarket({
        availableLiquidity: "9000",
        availableLiquidityRaw: "9000000000",
      });
      s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
        .shared(WalletKey, connected)
        .shared(BorrowEntryKey, {
          form: formWith({
            selectedMarketId: market.id,
            selectedCollateralTokenId: weth,
            borrowAmount: "25",
            collateralAmount: "1",
          }),
        })
        .loaded("integrations", borrowIntegrations(integration))
        .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
        .loaded("positionMarkets", borrowMarkets(market))
        .loaded("tokenBalances", balances)
        .loaded("markets", borrowMarkets(market))
        .emitted(BorrowPageEvents.MarketsReady())
        .loaded("markets", borrowMarkets(market), { waiting: true })
        .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())], {
          waiting: true,
        })
        .expect(borrowed)
        .toHaveValue("25")
        // The market falls under the liquidity new borrows are offered at.
        .loaded("positionMarkets", borrowMarkets(drained))
        .loaded("markets", borrowMarkets(drained))
        .emitted(BorrowPageEvents.MarketsReady())
        .expectNone()
        .expect(borrowed)
        .toHaveValue("25")
        .expect(HtmlLocator.role("button", { name: "Review borrow" }))
        .toBeDisabled(false);
    })
  );

  it.effect(
    "keeps the draft while its market can't lend, and says so, until it can",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
        const borrowed = Locator.inside(
          Locator.testId("borrow-amount-section"),
          Locator.testId("number-input")
        );
        const review = HtmlLocator.role("button", { name: "Review borrow" });
        const paused = Locator.text(
          "You can't borrow from this market right now."
        );
        const isolated = makeBorrowMarket({ type: "isolated" });
        // Its last liquidity is lent out, and its collateral stops counting.
        const empty = makeBorrowMarket({
          availableLiquidity: "0",
          availableLiquidityRaw: "0",
          collateralTokens: [makeBorrowCollateralTokenDto({ maxLtv: "0" })],
          isBorrowEnabled: false,
          type: "isolated",
        });
        s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
          .shared(WalletKey, connected)
          .shared(BorrowEntryKey, {
            form: formWith({
              selectedMarketId: isolated.id,
              selectedCollateralTokenId: weth,
              borrowAmount: "25",
              collateralAmount: "1",
            }),
          })
          .loaded("integrations", borrowIntegrations(integration))
          .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
          .loaded("positionMarkets", borrowMarkets(isolated))
          .loaded("tokenBalances", balances)
          .loaded("markets", borrowMarkets(isolated, otherMarket))
          .emitted(BorrowPageEvents.MarketsReady())
          .expect(paused)
          .toBeAbsent()
          .loaded("markets", borrowMarkets(empty, otherMarket))
          .emitted(BorrowPageEvents.MarketsReady())
          .expectNone()
          .expect(borrowed)
          .toHaveValue("25")
          .expect(paused)
          .toExist()
          .expect(review)
          .toBeDisabled()
          .loaded("markets", borrowMarkets(isolated, otherMarket))
          .emitted(BorrowPageEvents.MarketsReady())
          .expect(paused)
          .toBeAbsent()
          .expect(review)
          .toBeDisabled(false);
      })
  );

  it.effect("shows the form and market before protocol metadata arrives", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
      const amount = Locator.testId("borrow-amount-section");
      const details = Locator.text("Borrow APY");
      s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
        .shared(WalletKey, connected)
        .shared(BorrowEntryKey, {
          form: formWith({ selectedMarketId: market.id }),
        })
        .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
        .loaded("positionMarkets", borrowMarkets(market))
        .loaded("tokenBalances", balances)
        .loaded("markets", borrowMarkets(market))
        .emitted(BorrowPageEvents.MarketsReady())
        .keepPending("integrations")
        .expect(amount)
        .toExist()
        .expect(details)
        .toExist()
        .loaded("integrations", borrowIntegrations(integration))
        .expect(amount)
        .toExist()
        .expect(details)
        .toExist();
    })
  );

  it.effect("asks for a wallet while none is connected", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
      s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
        .shared(WalletKey, walletShare(disconnectedNormalizedWalletState))
        .shared(BorrowEntryKey, { form: null })
        .expect(Locator.text("Connect wallet"))
        .toExist();
    })
  );

  it.effect("offers the way back to a Borrow network", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(BorrowEntryPageNoDeps, { flow: null });
      s.shared(WidgetInstanceKey, yield* instanceShare(borrowHost))
        .shared(
          WalletKey,
          walletShare(
            connectedWallet({ chain: base, connectorChains: [mainnet, base] })
          )
        )
        .shared(BorrowEntryKey, { form: null })
        .keepPending("markets")
        .keepPending("integrations")
        .keepPending("positionData")
        .keepPending("positionMarkets")
        .keepPending("tokenBalances")
        .expect(Locator.text("Select a borrow market"))
        .toExist();
    })
  );
});
