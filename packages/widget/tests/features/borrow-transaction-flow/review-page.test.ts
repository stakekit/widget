/**
 * A Borrow flow's Review as it reads (ported from the old package's
 * `borrow-review-presentation.dom.test.tsx`): its heading and facts, the
 * gas left to the wallet, warnings, the Risk Gate's block and why a
 * confirmation failed.
 */
import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import type { BorrowReview } from "../../../src/domain/borrow-flow/review-intake.ts";
import { BorrowReviewPage } from "../../../src/features/borrow-transaction-flow/components/review-page.ts";
import type { BorrowConstraintWarning } from "../../../src/features/borrow-transaction-flow/index.ts";
import type { ConfirmationFailure } from "../../../src/features/borrow-transaction-flow/model/confirmation.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { borrowReview, withdrawReview } from "./fixtures.ts";

const translator = standaloneTranslator();
const ReviewMessage = Schema.Literals(["Confirm", "Terms", "Tip"]);

/** Review of `review`, with `failure` from the last confirmation. */
const reviewScene = (
  review: BorrowReview,
  failure: ConfirmationFailure | null = null,
  warnings: ReadonlyArray<BorrowConstraintWarning> = []
) =>
  HtmlScene.make(
    Html.component({
      name: "BorrowReview",
      model: Schema.Null,
      message: ReviewMessage,
    }).make({
      init: () => null,
      update: ($) => $.model,
      view: (h) =>
        BorrowReviewPage<typeof ReviewMessage.Type>(h, {
          translator,
          hideGasFee: false,
          review,
          header: null,
          confirming: false,
          failure,
          warnings,
          gasTipOpen: false,
          onGasTip: () => "Tip",
          onConfirm: "Confirm",
          onTerms: "Terms",
        }),
    }),
    {}
  );

const confirm = HtmlLocator.role("button", { name: "Confirm" });
const heading = (name: string) => HtmlLocator.role("heading", { name });

describe("Borrow Review", () => {
  it.effect("titles Review with the action, asset, provider and network", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene(borrowReview);
      s.expect(heading("Borrow USDC"))
        .toExist()
        .expect(Locator.text("Morpho Blue · Base"))
        .toExist()
        .expect(Locator.text("cbBTC / USDC"))
        .toExist()
        .expect(
          Locator.text(borrowReview.command.args.marketId, { exact: false })
        )
        .toBeAbsent();
    })
  );

  it.effect("lists what its page warns of beside its own warnings", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene(
        {
          ...borrowReview,
          summary: {
            ...borrowReview.summary,
            warnings: ["AmountExceedsAvailableLiquidity"],
          },
        },
        null,
        ["AmountExceedsWalletBalance"]
      );
      s.expect(Locator.text("available market liquidity", { exact: false }))
        .toExist()
        .expect(Locator.text("current wallet balance", { exact: false }))
        .toExist();
    })
  );

  it.effect("heads Review with the repaid amount and its USD value", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene({
        ...borrowReview,
        summary: {
          action: "repay",
          debtBalance: { before: "400", after: "375" },
          amountUsd: "25",
          borrowAmount: "25",
          existingDebtUsd: "400",
          loanTokenSymbol: "USDC",
          marketLabel: "cbBTC / USDC",
          network: "base",
          projectedDebtUsd: "375",
          providerName: "Morpho Blue",
          riskStatus: "available",
          projectedLtv: "0.25",
          warnings: [],
        },
      });
      s.expect(heading("Repay USDC"))
        .toExist()
        .expect(Locator.text("25 USDC"))
        .toExist()
        .expect(Locator.text("$25.00"))
        .toExist()
        .expect(heading("Estimated position"))
        .toExist()
        .expect(Locator.text("400 → 375 USDC"))
        .toExist()
        .expect(Locator.text("$400.00 → $375.00"))
        .toExist()
        .expect(Locator.text("Borrow amount"))
        .toBeAbsent();
    })
  );

  it.effect("says what a repayment above the known debt should take", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene({
        ...borrowReview,
        summary: {
          action: "repay",
          debtBalance: { before: "400", after: "0" },
          amountUsd: "500",
          borrowAmount: "500",
          existingDebtUsd: "400",
          loanTokenSymbol: "USDC",
          marketLabel: "cbBTC / USDC",
          network: "base",
          projectedDebtUsd: "0",
          providerName: "Morpho Blue",
          riskStatus: "unavailable",
          warnings: ["AmountExceedsPositionBalance"],
        },
      });
      s.expect(Locator.text("500 USDC"))
        .toExist()
        .expect(Locator.text("$500.00"))
        .toExist()
        .expect(Locator.text("Expected to be repaid"))
        .toExist()
        .expect(Locator.text("≈ 400 USDC"))
        .toExist();
    })
  );

  it.effect(
    "shows a small withdrawal exactly even when USD and risk are unavailable",
    () =>
      Effect.gen(function* () {
        if (withdrawReview.summary.action !== "withdraw")
          throw new Error("Expected withdrawal");
        const s = yield* reviewScene({
          ...withdrawReview,
          summary: {
            ...withdrawReview.summary,
            collateralAmount: "0.000001",
            suppliedBalance: { before: "0.000002", after: "0.000001" },
            amountUsd: "0",
            projectedCollateralUsd: null,
          },
        });
        s.expect(Locator.text("0.000001 USDC"))
          .toExist()
          .expect(Locator.text("0.000002 → 0.000001 USDC"))
          .toExist()
          .expect(Locator.text("$0.00", { exact: false }))
          .toBeAbsent();
      })
  );

  it.effect("titles a collateral toggle with its asset", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene({
        ...borrowReview,
        summary: {
          action: "disableCollateral",
          collateralTokenSymbol: "USDC",
          existingCollateralUsd: "100",
          projectedCollateralUsd: null,
          marketLabel: "USDC",
          network: "ethereum",
          providerName: "Aave V3",
          riskStatus: "unavailable",
          warnings: [],
        },
      });
      s.expect(heading("Disable USDC as collateral"))
        .toExist()
        .expect(Locator.text("Aave V3 · Ethereum"))
        .toExist();
    })
  );

  it.effect("leaves the gas fee to the wallet and links the terms", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene(borrowReview);
      s.expect(
        Locator.inside(
          Locator.testId("borrow-review-gas-fee"),
          Locator.text("Estimated in your wallet")
        )
      )
        .toExist()
        .expect(
          Locator.and(
            Locator.attr("href", "https://docs.yield.xyz/docs/terms-of-use"),
            Locator.text("Terms of Use", { exact: false })
          )
        )
        .toExist();
    })
  );

  it.effect("shows current to projected risk", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene({
        ...borrowReview,
        summary: {
          ...borrowReview.summary,
          currentHealthFactor: "2",
          currentLtv: "0.4",
          projectedHealthFactor: "1.5",
          projectedLtv: "0.5",
          riskStatus: "available",
        } as BorrowReview["summary"],
      });
      s.expect(Locator.text("40% → 50%"))
        .toExist()
        .expect(Locator.text("2 → 1.5"))
        .toExist();
    })
  );

  it.effect("says when the projected risk is an estimate", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene({
        ...borrowReview,
        summary: {
          ...borrowReview.summary,
          projectedHealthFactor: "1.72",
          projectedLtv: "0.5",
          riskIsEstimate: true,
          riskStatus: "available",
        } as BorrowReview["summary"],
      });
      s.expect(
        Locator.text(
          "Estimated from market prices. The protocol may value this position differently."
        )
      )
        .toExist()
        .expect(confirm)
        .toBeDisabled(false);
    })
  );

  it.effect("keeps the fee rows and Confirm when risk is unavailable", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene(borrowReview);
      s.expect(Locator.text("0.025 cbBTC"))
        .toExist()
        .expect(Locator.text("0.475 cbBTC"))
        .toExist()
        .expect(
          Locator.text(
            "We couldn't compute the LTV and health factor from this position's data."
          )
        )
        .toExist()
        .expect(confirm)
        .toBeDisabled(false);
    })
  );

  it.effect("shows known constraint warnings without blocking Confirm", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene({
        ...borrowReview,
        summary: {
          ...borrowReview.summary,
          warnings: ["RiskCapacityExceeded"],
        },
      });
      s.expect(Locator.text("Review warning"))
        .toExist()
        .expect(
          Locator.text("exceeds the currently known borrow capacity", {
            exact: false,
          })
        )
        .toExist()
        .expect(confirm)
        .toBeDisabled(false);
    })
  );

  it.effect("warns about added risk it couldn't compute", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene({
        ...borrowReview,
        riskVerdict: { _tag: "Warn", warnings: ["RiskUnavailable"] },
        summary: { ...borrowReview.summary, warnings: ["RiskUnavailable"] },
      });
      s.expect(
        Locator.text("It may increase the liquidation risk.", { exact: false })
      )
        .toExist()
        .expect(confirm)
        .toBeDisabled(false);
    })
  );

  it.effect.each([
    ["healthFactor", "health factor would fall below 1"],
    ["ltv", "LTV would exceed the market's max LTV"],
  ] as const)("blocks Confirm on a %s Block verdict", ([reason, copy]) =>
    Effect.gen(function* () {
      const s = yield* reviewScene({
        ...borrowReview,
        riskVerdict: { _tag: "Block", reason },
      });
      s.expect(Locator.text(copy, { exact: false }))
        .toExist()
        .expect(confirm)
        .toBeDisabled();
    })
  );

  it.effect(
    "decides Confirm from the carried verdict, not the displayed risk figures",
    () =>
      Effect.gen(function* () {
        const s = yield* reviewScene({
          ...borrowReview,
          summary: {
            ...borrowReview.summary,
            maxLtv: "0.75",
            projectedHealthFactor: "0.8",
            projectedLtv: "0.9",
            riskStatus: "available",
          } as BorrowReview["summary"],
        });
        s.expect(confirm).toBeDisabled(false);
      })
  );

  it.effect("shows the API's reason when it refused the action", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene(borrowReview, {
        _tag: "Rejected",
        reason: "Insufficient WETH.",
      });
      s.expect(HtmlLocator.role("alert")).toHaveText(
        /Borrow failed[\s\S]*Insufficient WETH\./
      );
    })
  );

  it.effect("explains any other failure plainly", () =>
    Effect.gen(function* () {
      const s = yield* reviewScene(borrowReview, { _tag: "Failed" });
      s.expect(HtmlLocator.role("alert")).toHaveText(
        /We couldn't prepare this transaction\. Please try again\./
      );
    })
  );
});
