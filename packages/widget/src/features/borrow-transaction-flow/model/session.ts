/**
 * What a Borrow flow's Session starts from (spec §5): the prepared action
 * Review confirms and where the flow began, a new borrow's entry form or a
 * market position's page.
 */
import { Equal, Schema } from "effect";

import {
  BorrowEntryFlowDetails,
  BorrowReview,
} from "../../../domain/borrow-flow/review-intake.ts";
import { MarketId } from "../../../domain/borrow/ids.ts";

/**
 * Where the flow began: the Borrow entry, with what its details described
 * then, or a market position's page, by its market.
 */
export const BorrowTransactionFlowEntry = Schema.Union([
  Schema.TaggedStruct("BorrowEntry", {
    details: Schema.toType(BorrowEntryFlowDetails),
  }),
  Schema.TaggedStruct("MarketPosition", { marketId: MarketId }),
]);
export type BorrowTransactionFlowEntry = typeof BorrowTransactionFlowEntry.Type;

/** A Borrow flow's intake: the prepared action and where the flow began. */
export const BorrowFlowIntake = Schema.Struct({
  review: Schema.toType(BorrowReview),
  entry: BorrowTransactionFlowEntry,
});
export type BorrowFlowIntake = typeof BorrowFlowIntake.Type;

/** The Wallet Scope Owner the intake was prepared for. */
export const intakeOwner = ({ review }: BorrowFlowIntake) => ({
  address: review.command.address,
  network: review.summary.network,
});

/** Whether both prepare the same command; their summaries' figures move. */
export const sameIntakeAction = (
  one: BorrowFlowIntake,
  other: BorrowFlowIntake
): boolean => Equal.equals(one.review.command, other.review.command);

/**
 * What `borrowReviewClicked` reports of a Borrow entry's Review: the amounts
 * and the market and collateral chosen.
 */
export const getBorrowReviewTrackingProperties = ({
  command,
  summary,
}: BorrowReview) => ({
  borrowAmount: "borrowAmount" in summary ? summary.borrowAmount : "0",
  collateralAmount:
    "collateralAmount" in summary ? summary.collateralAmount : "0",
  collateralTokenAddress: command.args.collateralTokenAddress,
  collateralTokenSymbol:
    "collateralTokenSymbol" in summary
      ? summary.collateralTokenSymbol
      : undefined,
  marketId: command.args.marketId,
});
