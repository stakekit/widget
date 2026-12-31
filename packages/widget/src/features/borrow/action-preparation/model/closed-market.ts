import type { TokenBalance } from "../../../../domain/finance/models.ts";
import type {
  BorrowConstraintWarning,
  BorrowTransactionFlowReview,
} from "../../../borrow-transaction-flow/index.ts";
import { isBalanceAt } from "./wallet-balances.ts";

/**
 * Warns when the wallet holds less than a closed market's repayment takes.
 * Manage prepares that review without the wallet's balances, null while
 * unknown.
 */
export const closedMarketWarnings = (
  { command, summary }: BorrowTransactionFlowReview,
  tokenBalances: ReadonlyArray<TokenBalance> | null
): ReadonlyArray<BorrowConstraintWarning> => {
  const { tokenAddress } = command.args;
  if (
    summary.action !== "repay" ||
    tokenAddress === undefined ||
    tokenBalances === null
  ) {
    return [];
  }
  const held = tokenBalances.find((balance) =>
    isBalanceAt(balance, summary.network, tokenAddress)
  );
  return held?.amount.gte(summary.debtBalance.before) === true
    ? []
    : ["AmountExceedsWalletBalance"];
};
