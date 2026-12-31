import type { UnmanagedBalance } from "../borrow/borrow-positions.ts";
import type { WalletAddress } from "../identity/identifiers.ts";
import type { BorrowReview } from "./review-intake.ts";

/**
 * The way out of a closed market: repaying the whole debt, or withdrawing the
 * whole supply once it backs no debt. Null where there is none: the API offers
 * no such action, or the amount to withdraw is as last read, while a full
 * repayment names no amount. Without the market there is no risk to project;
 * neither action can add any.
 */
export const prepareClosedMarketExit = ({
  address,
  unmanaged,
}: {
  readonly address: WalletAddress;
  readonly unmanaged: UnmanagedBalance;
}): BorrowReview | null => {
  const { balance, integration, market, network, upToDate } = unmanaged;
  if (market !== "closed" || !balance.balance.gt(0)) return null;

  const amount = balance.balance.toString(10);
  const amountUsd = balance.balanceUsd.toString(10);
  const change = { before: amount, after: "0" };
  const request = { address, integrationId: integration.id };
  const riskVerdict = { _tag: "Allow" } as const;
  const common = {
    amountUsd,
    marketLabel: balance.tokenSymbol,
    network,
    providerName: integration.name,
    riskStatus: "unavailable",
    warnings: [],
  } as const;

  if (unmanaged.side === "debt") {
    const repay = balance.pendingActions.find(({ type }) => type === "repay");
    if (repay === undefined) return null;
    const { marketId, tokenAddress } = repay.args;
    return {
      command: {
        ...request,
        action: "repay",
        args: { marketId, repayAll: true, tokenAddress },
      },
      riskVerdict,
      summary: {
        ...common,
        action: "repay",
        borrowAmount: amount,
        debtBalance: change,
        existingDebtUsd: amountUsd,
        loanTokenSymbol: balance.tokenSymbol,
        projectedDebtUsd: "0",
      },
    };
  }

  const withdraw = balance.pendingActions.find(
    ({ type }) => type === "withdraw"
  );
  if (withdraw === undefined || !upToDate || unmanaged.backsDebt) return null;
  const { marketId, tokenAddress } = withdraw.args;
  return {
    command: {
      ...request,
      action: "withdraw",
      args: { amount, marketId, tokenAddress },
    },
    riskVerdict,
    summary: {
      ...common,
      action: "withdraw",
      collateralAmount: amount,
      collateralTokenSymbol: balance.tokenSymbol,
      existingCollateralUsd: amountUsd,
      // A pool's other collateral isn't known here.
      projectedCollateralUsd: null,
      suppliedBalance: change,
    },
  };
};
