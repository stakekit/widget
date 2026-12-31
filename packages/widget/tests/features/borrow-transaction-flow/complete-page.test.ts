/**
 * A Borrow flow's Complete (ported from the old package's
 * `borrow-flow-settled-position.test.ts` and Complete's cases): Review's
 * estimate until the positions are read after the action, then the settled
 * position and where Done leads.
 */
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import type { BorrowReview } from "../../../src/domain/borrow-flow/review-intake.ts";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope.ts";
import {
  BorrowCompletePage,
  RefreshSettledPosition,
} from "../../../src/features/borrow-transaction-flow/components/complete-page.ts";
import type { BorrowFlowIntake } from "../../../src/features/borrow-transaction-flow/model/session.ts";
import { WidgetInstanceKey } from "../../../src/features/widget-instance/index.ts";
import { ApiRequestError } from "../../../src/services/api/resource-sources.ts";
import { BorrowTransactionWorkflowInput } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import {
  borrowMarkets,
  makeBorrowAccountSnapshot,
  makeBorrowDebtBalanceDto,
  makeBorrowMarket,
  makeBorrowSupplyBalanceDto,
  readBorrowAccount,
  emptyBorrowAccount,
  makeBorrowIntegration,
} from "../../fixtures/borrow.ts";
import { instanceShare } from "../../support/instance-share.ts";
import { executionFixture } from "../../support/transaction-workflow.ts";
import {
  borrowAction,
  borrowEntryFlowDetails,
  borrowReview,
  withdrawReview,
} from "./fixtures.ts";

const market = makeBorrowMarket();
const owner = new WalletScopeKey({
  address: withdrawReview.command.address,
  network: "ethereum",
});
const onMarket = (review: BorrowReview): BorrowReview =>
  ({
    ...review,
    command: {
      ...review.command,
      integrationId: market.integrationId,
      args: { ...review.command.args, marketId: market.id },
    },
    summary: { ...review.summary, network: "ethereum" },
  }) as BorrowReview;

const withdrawal: BorrowFlowIntake = {
  review: onMarket(withdrawReview),
  entry: { _tag: "MarketPosition", marketId: market.id },
};
const newBorrow: BorrowFlowIntake = {
  review: onMarket(borrowReview),
  entry: { _tag: "BorrowEntry", details: borrowEntryFlowDetails },
};

/** The action's Execution, completed with its transaction sent. */
const completed = executionFixture(
  new BorrowTransactionWorkflowInput({
    action: borrowAction(),
    walletScope: owner,
  }),
  "completed"
);

/** $1,000 of WETH behind $400 of USDC debt in the market. */
const account = makeBorrowAccountSnapshot({
  debtBalances: [makeBorrowDebtBalanceDto()],
  supplyBalances: [makeBorrowSupplyBalanceDto()],
  totalCollateralUsd: "1000",
  totalSuppliedUsd: "1000",
});

const completeOf = (intake: BorrowFlowIntake) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(BorrowCompletePage, {
      intake,
      state: completed,
      owner,
    });
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .loaded("positionMarkets", borrowMarkets(market));
  });

const offline = new ApiRequestError({
  cause: new Error("offline"),
  failure: { _tag: "Unreachable" },
  operation: "borrow-positions",
});

const button = (name: string) => HtmlLocator.role("button", { name });

describe("Borrow Complete", () => {
  it.effect("estimates the position until it is read after the action", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(withdrawal);
      s.loaded("positionData", [readBorrowAccount(account)])
        .expect(Locator.text("Estimated position"))
        .toExist()
        // The cached positions may predate the action: no way back yet.
        .expect(button("Done"))
        .toExist()
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(Locator.text("Updated position"))
        .toExist()
        .expect(button("Done"))
        .toExist()
        .expect(Locator.text("Withdrawal complete"))
        .toExist();
    })
  );

  it.effect("keeps the settled position through a scheduled refetch", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(newBorrow);
      const settled = [readBorrowAccount(account)];
      s.loaded("positionData", settled)
        .resolve(RefreshSettledPosition, Component.noop)
        .loaded("positionData", settled, { waiting: true })
        .loaded("positionMarkets", borrowMarkets(market), { waiting: true })
        .expect(Locator.text("Updated position"))
        .toExist()
        .expect(button("View position"))
        .toExist();
    })
  );

  it.effect(
    "keeps showing the positions read since after a failed refetch",
    () =>
      Effect.gen(function* () {
        const s = yield* completeOf(newBorrow);
        s.loaded("positionData", [readBorrowAccount(account)])
          .resolve(RefreshSettledPosition, Component.noop)
          .loadFailed("positionData", offline)
          .expect(Locator.text("Updated position"))
          .toExist()
          .expect(button("View position"))
          .toExist();
      })
  );

  it.effect("settles on a later read when the first one failed", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(newBorrow);
      s.loadFailed("positionData", offline)
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(Locator.text("Estimated position"))
        .toExist()
        .loaded("positionData", [readBorrowAccount(account)])
        .expect(Locator.text("Updated position"))
        .toExist();
    })
  );

  it.effect("drops the position once a settled read has no such market", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(newBorrow);
      s.loaded("positionData", [readBorrowAccount(account)])
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(button("View position"))
        .toExist()
        .loaded("positionMarkets", borrowMarkets())
        .expect(button("View position"))
        .toBeAbsent()
        .expect(Locator.text("Updated position", { exact: false }))
        .toBeAbsent()
        .expect(Locator.text("Estimated position", { exact: false }))
        .toBeAbsent()
        .expect(button("Done"))
        .toExist();
    })
  );

  it.effect("settles the debt left in a closed market", () =>
    Effect.gen(function* () {
      const repayment: BorrowFlowIntake = {
        ...withdrawal,
        review: {
          ...withdrawal.review,
          summary: {
            action: "repay",
            amountUsd: "400",
            borrowAmount: "400",
            debtBalance: { before: "400", after: "0" },
            existingDebtUsd: "400",
            loanTokenSymbol: "USDC",
            marketLabel: "USDC",
            network: "ethereum",
            projectedDebtUsd: "0",
            providerName: "Aave V3",
            riskStatus: "unavailable",
            warnings: [],
          },
        },
      };
      const s = yield* completeOf(repayment);
      s.loaded("positionMarkets", borrowMarkets())
        .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(Locator.text("Updated position"))
        .toExist()
        .expect(Locator.text("$400.00 → $0.00"))
        .toExist()
        // Interest since the repayment was built can stay behind.
        .loaded("positionData", [
          readBorrowAccount(
            makeBorrowAccountSnapshot({
              debtBalances: [
                makeBorrowDebtBalanceDto({ balance: "3", balanceUsd: "3" }),
              ],
            })
          ),
        ])
        .expect(Locator.text("$400.00 → $3.00"))
        .toExist();
    })
  );

  it.effect("leads back to the positions once the action closed it", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(withdrawal);
      s.loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(button("Back to positions"))
        .toExist();
    })
  );

  it.effect(
    "never calls a position closed when its integration couldn't be read",
    () =>
      Effect.gen(function* () {
        const s = yield* completeOf(withdrawal);
        s.loaded("positionData", [
          { _tag: "Unread", integration: makeBorrowIntegration() },
        ])
          .resolve(RefreshSettledPosition, Component.noop)
          .expect(Locator.text("Estimated position"))
          .toExist()
          .expect(button("Back to positions"))
          .toBeAbsent()
          // The account from before the action settles nothing either.
          .loaded("positionData", [
            { ...readBorrowAccount(account), _tag: "Kept" },
          ])
          .expect(Locator.text("Estimated position"))
          .toExist()
          .loaded("positionData", [readBorrowAccount(emptyBorrowAccount())])
          .expect(button("Back to positions"))
          .toExist();
      })
  );

  it.effect("never calls a position closed when its market can't be read", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(withdrawal);
      s.loaded("positionData", [readBorrowAccount(account)])
        .loaded("positionMarkets", { items: [], rejected: [market.id] })
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(Locator.text("Estimated position"))
        .toExist()
        .expect(button("Back to positions"))
        .toBeAbsent()
        .loaded("positionMarkets", borrowMarkets(market))
        .expect(Locator.text("Updated position"))
        .toExist();
    })
  );

  it.effect("says about what a repayment above the debt took", () =>
    Effect.gen(function* () {
      const s = yield* completeOf({
        ...withdrawal,
        review: {
          ...withdrawal.review,
          summary: {
            action: "repay",
            debtBalance: { before: "400", after: "0" },
            amountUsd: "500",
            borrowAmount: "500",
            existingDebtUsd: "400",
            loanTokenSymbol: "USDC",
            marketLabel: "WETH / USDC",
            network: "ethereum",
            projectedDebtUsd: "0",
            providerName: "Aave V3",
            riskStatus: "unavailable",
            warnings: ["AmountExceedsPositionBalance"],
          },
        },
      });
      s.keepPending("positionData")
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(Locator.testId("borrow-complete-amount"))
        .toHaveText(/≈ 400 USDC[\s\S]*\$400\.00/);
    })
  );

  it.effect("settles while another integration can't be read", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(newBorrow);
      s.loaded("positionData", [
        readBorrowAccount(account),
        {
          _tag: "Unread",
          integration: makeBorrowIntegration({ id: "morpho-blue" }),
        },
      ])
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(Locator.text("Updated position"))
        .toExist();
    })
  );

  it.effect("offers a new loan's position beside Done", () =>
    Effect.gen(function* () {
      const s = yield* completeOf(newBorrow);
      s.loaded("positionData", [readBorrowAccount(account)])
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(button("View position"))
        .toExist()
        .expect(button("Done"))
        .toExist();
    })
  );

  it.effect("names the asset a collateral toggle completed for", () =>
    Effect.gen(function* () {
      const s = yield* completeOf({
        ...withdrawal,
        review: {
          ...withdrawal.review,
          summary: {
            ...withdrawal.review.summary,
            action: "enableCollateral",
            collateralTokenSymbol: "WETH",
          },
        } as BorrowReview,
      });
      s.loaded("positionData", [readBorrowAccount(account)])
        .resolve(RefreshSettledPosition, Component.noop)
        .expect(Locator.text("WETH enabled as collateral"))
        .toExist()
        .expect(Locator.text("Withdrawal complete"))
        .toBeAbsent();
    })
  );
});
