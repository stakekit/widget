import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import { IntegrationId } from "../../../../src/domain/borrow/ids.ts";
import { YieldId } from "../../../../src/domain/identity/identifiers.ts";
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
  borrowMarkets,
  makeBorrowAccountSnapshot,
  makeBorrowDebtBalanceDto,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
  readBorrowAccount,
  usdcTokenAddress,
  wethTokenAddress,
  emptyBorrowAccount,
  makeBorrowIntegration,
} from "../../../fixtures/borrow.ts";
import {
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import {
  ledgerLiveTron,
  otherTronWallet,
  tronPosition,
  tronStaking,
  withdrawableBalance,
} from "../../../support/tron-wallets.ts";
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
  host?: HostInput,
  wallet = walletShare(connectedWallet())
) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(component, {});
    return s
      .shared(WidgetInstanceKey, yield* instanceShare(host))
      .shared(WalletKey, wallet)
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

  it.effect("calls out only what the wallet can sign", () =>
    Effect.gen(function* () {
      const ready = Locator.text("Ready to withdraw");
      const row = HtmlLocator.role("link", {
        name: new RegExp(tronStaking.metadata.name),
      });
      const withdrawable = walletPositions([
        tronPosition([withdrawableBalance]),
      ]);
      const tronYields = { items: [tronStaking], missingYieldIds: [] };

      const other = yield* page(
        PositionsPageNoDeps,
        undefined,
        otherTronWallet
      );
      other
        .loaded("positions", withdrawable)
        .loaded("yields", tronYields)
        .expect(ready)
        .toExist();

      const ledger = yield* page(
        PositionsPageNoDeps,
        undefined,
        ledgerLiveTron
      );
      ledger
        .loaded("positions", withdrawable)
        .loaded("yields", tronYields)
        .expect(row)
        .toExist()
        .expect(ready)
        .toBeAbsent();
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

const repayButton = HtmlLocator.role("button", { name: "Repay USDC" });
const withdrawButton = HtmlLocator.role("button", { name: "Withdraw WETH" });

const closedDebt = makeBorrowDebtBalanceDto({
  marketId: "delisted",
  pendingActions: [
    {
      args: { marketId: "delisted", tokenAddress: usdcTokenAddress },
      label: "Repay",
      type: "repay",
    },
  ],
});
const closedSupply = makeBorrowSupplyBalanceDto({
  marketId: "delisted",
  pendingActions: [
    {
      args: {
        amountRaw: "500000000000000000",
        marketId: "delisted",
        tokenAddress: wethTokenAddress,
      },
      label: "Withdraw",
      type: "withdraw",
    },
  ],
});

/** Manage with Borrow on and this account, all of it in a closed market. */
const closedMarketPage = (
  account: Parameters<typeof makeBorrowAccountSnapshot>[0]
) =>
  Effect.gen(function* () {
    const s = yield* page(ManagePageNoDeps, {
      apiKey: "key",
      layout: "dashboard",
      borrowEnabled: true,
    });
    return s
      .loaded("positions", walletPositions([]))
      .loaded("yields", { items: [], missingYieldIds: [] })
      .loaded("positionMarkets", borrowMarkets())
      .loaded("positionData", [
        readBorrowAccount(makeBorrowAccountSnapshot(account)),
      ]);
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
          .loaded("positionMarkets", borrowMarkets(makeBorrowMarket()))
          .loaded("positionData", [readBorrowAccount()])
          .expect(HtmlLocator.role("link", { name: /USDC/ }))
          .toExist()
          .expect(positionLink)
          .toBeAbsent()
          .loaded("yields", yields)
          .expect(positionLink)
          .toExist();
      })
  );

  it.effect(
    "lists a balance in a closed market once, with nothing to open",
    () =>
      Effect.gen(function* () {
        const s = yield* page(ManagePageNoDeps, {
          apiKey: "key",
          layout: "dashboard",
          borrowEnabled: true,
        });
        s.loaded("positions", walletPositions([]))
          .loaded("yields", { items: [], missingYieldIds: [] })
          .loaded("positionMarkets", borrowMarkets())
          .loaded("positionData", [
            readBorrowAccount(
              makeBorrowAccountSnapshot({
                debtBalances: [
                  makeBorrowDebtBalanceDto({
                    balance: "820",
                    balanceUsd: "820",
                  }),
                ],
                totalBorrowedUsd: "820",
              })
            ),
          ])
          .expect(Locator.text("This market is closed"))
          .toExist()
          .expect(Locator.text("820 USDC"))
          .toExist()
          .expect(Locator.text("1 active"))
          .toExist()
          // The summary's debt is the account's, not added to by the row.
          .expect(summary)
          .toHaveText(/Debt\$820\.00/)
          .expect(Locator.testId("positions-empty"))
          .toBeAbsent()
          .expect(HtmlLocator.role("link", { name: /USDC/ }))
          .toBeAbsent()
          // The API offers no repayment of this one.
          .expect(repayButton)
          .toBeAbsent();
      })
  );

  it.effect("opens Review of repaying a closed market's whole debt", () =>
    Effect.gen(function* () {
      const s = yield* closedMarketPage({
        debtBalances: [closedDebt],
        supplyBalances: [closedSupply],
      });
      s.expect(
        Locator.text("This market is closed. Repay your debt to withdraw this.")
      )
        .toExist()
        .expect(withdrawButton)
        .toBeAbsent()
        .click(repayButton)
        .emitted({
          _tag: "OpenedPosition",
          visit: {
            anchor: null,
            order: [
              "section:borrow",
              "borrow-unmanaged:delisted:debt:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
              "borrow-unmanaged:delisted:supply:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
            ],
          },
        })
        .expectExact(Router.Push)
        .check(({ pending }) => {
          const push = pending.at(0);
          assert.isDefined(push);
          const { route } = push.command.args as {
            route: {
              _tag: string;
              params: object;
              search: { intake?: { command: unknown } };
            };
          };
          assert.strictEqual(route._tag, "BorrowPositionReview");
          assert.deepStrictEqual(route.params, { marketId: "delisted" });
          assert.deepInclude(route.search.intake?.command, {
            action: "repay",
            args: {
              marketId: "delisted",
              repayAll: true,
              tokenAddress: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
            },
          });
        })
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect("opens Review of withdrawing all a closed market holds", () =>
    Effect.gen(function* () {
      const s = yield* closedMarketPage({
        debtBalances: [],
        supplyBalances: [closedSupply],
      });
      s.expect(Locator.text("This market is closed"))
        .toExist()
        .click(withdrawButton)
        .emitted({
          _tag: "OpenedPosition",
          visit: {
            anchor: null,
            order: [
              "section:borrow",
              "borrow-unmanaged:delisted:supply:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
            ],
          },
        })
        .expectExact(Router.Push)
        .resolve(Router.Push, "navigated");
    })
  );

  it.effect(
    "doesn't call a market closed when only its details are unread",
    () =>
      Effect.gen(function* () {
        const s = yield* page(ManagePageNoDeps, {
          apiKey: "key",
          layout: "dashboard",
          borrowEnabled: true,
        });
        s.loaded("positions", walletPositions([]))
          .loaded("yields", { items: [], missingYieldIds: [] })
          .loaded("positionMarkets", {
            items: [],
            rejected: [makeBorrowMarket().id],
          })
          .loaded("positionData", [readBorrowAccount()])
          .expect(Locator.text("Market details unavailable"))
          .toExist()
          .expect(Locator.text("400 USDC"))
          .toExist()
          .expect(Locator.text("This market is closed", { exact: false }))
          .toBeAbsent();
      })
  );

  it.effect("isn't empty while an integration couldn't be checked", () =>
    Effect.gen(function* () {
      const s = yield* page(ManagePageNoDeps, {
        apiKey: "key",
        layout: "dashboard",
        borrowEnabled: true,
      });
      s.loaded("positions", walletPositions([]))
        .loaded("yields", { items: [], missingYieldIds: [] })
        .loaded("positionMarkets", borrowMarkets(makeBorrowMarket()))
        .loaded("positionData", [
          { _tag: "Unread", integration: makeBorrowIntegration() },
        ])
        .expect(Locator.testId("borrow-positions-unchecked"))
        .toExist()
        .expect(Locator.testId("positions-empty"))
        .toBeAbsent()
        .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
        .expect(Locator.testId("positions-empty"))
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

describe.each([
  ["Compact", PositionsPageNoDeps],
  ["Dashboard", ManagePageNoDeps],
])("%s positions the widget knows only in part", (_layout, component) => {
  const { metadata } = yieldApiYieldDtoFixture();
  const notice = Locator.testId("positions-unchecked");
  const empty = Locator.testId("positions-empty");
  const retry = HtmlLocator.role("button", { name: "Try again" });
  const aave = yieldApiYieldFixture({ id: "ethereum-aave-usdc" });
  const unseen = YieldId.make("ethereum-compound-usdc");
  const noYields = { items: [], missingYieldIds: [] };
  /** A row whose Yield is unknown goes by its token. */
  const tokenLink = HtmlLocator.role("link", {
    name: new RegExp(`${positionYield.token.symbol}.*Details unavailable`),
  });

  it.effect("marks a position it couldn't check as not up to date", () =>
    Effect.gen(function* () {
      const s = yield* page(component);
      s.loaded("positions", walletPositions([], { kept: [earnPosition()] }))
        .loaded("yields", yields)
        .expect(positionLink)
        .toHaveText(/Not up to date/)
        .expect(summary)
        .toHaveText(/\$5\.00/)
        // Only what was never seen needs naming.
        .expect(notice)
        .toBeAbsent()
        .loaded("positions", walletPositions([earnPosition()]))
        .expect(Locator.text("Not up to date", { exact: false }))
        .toBeAbsent();
    })
  );

  it.effect(
    "names a yield it couldn't check in place of Start earning, and checks again",
    () =>
      Effect.gen(function* () {
        const s = yield* page(component);
        s.loaded(
          "positions",
          walletPositions([], { unseen: [aave.id, unseen] })
        )
          .loaded("yields", noYields)
          .keepPending("uncheckedYields")
          .expect(notice)
          .toHaveText(/We couldn't check 2 yields/)
          .loaded("uncheckedYields", {
            items: [aave],
            missingYieldIds: [unseen],
          })
          .expect(notice)
          .toHaveText(
            new RegExp(`${aave.metadata.name} and ethereum-compound-usdc`)
          )
          .expect(empty)
          .toBeAbsent()
          .expect(Locator.text("Excludes 2 yields we couldn't check."))
          .toExist()
          .click(retry)
          .expectExact(RetryPositions)
          .resolve(RetryPositions, Component.noop)
          // The next check finds nothing: only now is the wallet empty.
          .loaded("positions", walletPositions([]))
          .expect(notice)
          .toBeAbsent()
          .expect(empty)
          .toExist();
      })
  );

  it.effect("names three yields it couldn't check and counts the rest", () =>
    Effect.gen(function* () {
      const s = yield* page(component);
      const unchecked = ["a", "b", "c", "d", "e"].map((name) =>
        yieldApiYieldFixture({
          id: `yield-${name}`,
          metadata: { ...metadata, name: `Vault ${name}` },
        })
      );
      s.loaded(
        "positions",
        walletPositions([], { unseen: unchecked.map(({ id }) => id) })
      )
        .loaded("yields", noYields)
        .loaded("uncheckedYields", {
          items: unchecked.slice(0, 3),
          missingYieldIds: [],
        })
        .expect(notice)
        .toHaveText(/Vault a, Vault b, Vault c,? and 2 more/);
    })
  );

  it.effect("reads by its ID a yield the list leaves out", () =>
    Effect.gen(function* () {
      const s = yield* page(component);
      s.loaded("positions", walletPositions([earnPosition()]))
        .loaded("yields", { items: [], missingYieldIds: [positionYield.id] })
        .keepPending("missingYields")
        .expect(positionLink)
        .toBeAbsent()
        .loaded("missingYields", { yieldId: positionYield.id }, positionYield)
        .expect(positionLink)
        .toExist();
    })
  );

  it.effect(
    "lists a position whose yield can't be read by its token and value, beside the others",
    () =>
      Effect.gen(function* () {
        const s = yield* page(component);
        const other = yieldApiYieldFixture({
          id: aave.id,
          metadata: { ...metadata, name: "Aave USDC" },
        });
        s.loaded(
          "positions",
          walletPositions([
            earnPosition(),
            earnPosition({ amount: "3", amountUsd: "7", integration: other }),
          ])
        )
          .loaded("yields", {
            items: [],
            missingYieldIds: [positionYield.id, other.id],
          })
          .loadFailed("missingYields", { yieldId: positionYield.id }, offline)
          .loaded("missingYields", { yieldId: other.id }, other)
          .expect(HtmlLocator.role("link", { name: /Aave USDC/ }))
          .toExist()
          .expect(tokenLink)
          .toHaveText(/2 ETH.*\$5\.00/)
          .expect(summary)
          .toHaveText(/\$12\.00/)
          .click(tokenLink)
          .emitted({
            _tag: "OpenedPosition",
            visit: {
              anchor: null,
              order: [
                `earn:${other.id}:default`,
                `earn:${positionYield.id}:default`,
              ],
            },
          })
          .expectExact(Router.Push)
          .resolve(Router.Push, "navigated");
      })
  );

  it.effect(
    "keeps the positions listed and offers a retry when their yields fail to load",
    () =>
      Effect.gen(function* () {
        const s = yield* page(component);
        s.loaded("positions", walletPositions([earnPosition()]))
          .loadFailed("yields", offline)
          // The list failed, not one yield: nothing is read by its ID.
          .expectNone()
          .expect(tokenLink)
          .toExist()
          .expect(summary)
          .toHaveText(/\$5\.00/)
          .expect(Locator.testId("positions-details-error"))
          .toExist()
          .click(retry)
          .expectExact(RetryPositions)
          .resolve(RetryPositions, Component.noop);
      })
  );
});

describe("Dashboard borrow positions the widget knows only in part", () => {
  const morpho = makeBorrowIntegration({
    id: "morpho-blue",
    name: "Morpho Blue Borrow",
  });
  const notice = Locator.testId("borrow-positions-unchecked");
  const loaded = Effect.gen(function* () {
    const s = yield* page(ManagePageNoDeps, {
      apiKey: "key",
      layout: "dashboard",
      borrowEnabled: true,
    });
    return s
      .loaded("positions", walletPositions([earnPosition()]))
      .loaded("yields", yields)
      .loaded("positionMarkets", borrowMarkets(makeBorrowMarket()));
  });

  it.effect(
    "names an integration it couldn't check, and what the total leaves out, until a retry",
    () =>
      Effect.gen(function* () {
        const s = yield* loaded;
        const aave = readBorrowAccount(
          makeBorrowAccountSnapshot({ totalSuppliedUsd: "1000" })
        );
        s.loaded("positionData", [
          aave,
          { _tag: "Unread", integration: morpho },
        ])
          .expect(notice)
          .toHaveText(/We couldn't check Morpho Blue/)
          .expect(summary)
          .toHaveText(/\$1,005\.00.*Debt\$400\.00/)
          .expect(Locator.text("Excludes 1 borrow provider we couldn't check."))
          .toExist()
          .click(HtmlLocator.role("button", { name: "Try again" }))
          .expectExact(RetryPositions)
          .resolve(RetryPositions, Component.noop)
          .loaded("positionData", [
            aave,
            readBorrowAccount(
              emptyBorrowAccount({ integrationId: morpho.id }),
              morpho
            ),
          ])
          .expect(notice)
          .toBeAbsent();
      })
  );

  it.effect(
    "marks an account's position and closed market's balance as not up to date",
    () =>
      Effect.gen(function* () {
        const s = yield* loaded;
        const account = readBorrowAccount(
          makeBorrowAccountSnapshot({
            debtBalances: [
              makeBorrowDebtBalanceDto(),
              makeBorrowDebtBalanceDto({
                marketId: "closed-market",
                tokenSymbol: "DAI",
              }),
            ],
          })
        );
        const row = HtmlLocator.role("link", { name: /USDC/ });
        const marks = Locator.text("Not up to date");
        s.loaded("positionData", [account])
          .expect(marks)
          .toBeAbsent()
          .loaded("positionData", [{ ...account, _tag: "Kept" }])
          .expect(row)
          .toHaveText(/Not up to date/)
          .expect(marks)
          .toHaveCount(2);
      })
  );

  it.effect("counts the integrations it can't name", () =>
    Effect.gen(function* () {
      const s = yield* loaded;
      const nameless = (id: string) => ({
        _tag: "Unread" as const,
        integration: { id: IntegrationId.make(id), name: null },
      });
      s.loaded("positionData", [readBorrowAccount(), nameless("new-lender")])
        .expect(notice)
        .toHaveText(/We couldn't check 1 borrow provider/)
        .expect(Locator.text("Excludes 1 borrow provider we couldn't check."))
        .toExist()
        .loaded("positionData", [
          readBorrowAccount(),
          { _tag: "Unread", integration: morpho },
          nameless("new-lender"),
        ])
        .expect(notice)
        .toHaveText(/We couldn't check Morpho Blue and 1 more/);
    })
  );

  it.effect("counts an account as last read, and names it", () =>
    Effect.gen(function* () {
      const s = yield* loaded;
      s.loaded("positionData", [{ ...readBorrowAccount(), _tag: "Kept" }])
        .expect(notice)
        .toHaveText(/We couldn't check Aave V3/)
        .expect(summary)
        .toHaveText(/Debt\$400\.00/)
        .expect(
          Locator.text("Excludes 1 borrow provider we couldn't check.", {
            exact: false,
          })
        )
        .toBeAbsent();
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
