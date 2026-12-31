import type { UnmanagedBalance } from "../borrow/borrow-positions.ts";
import type { TokenBalance } from "../finance/models.ts";
import {
  addressIdentity,
  type WalletAddress,
} from "../identity/identifiers.ts";
import type { BorrowReview } from "./review-intake.ts";

/** Whether the wallet is known to hold less than all of a debt. */
const exceedsWallet = (
  { balance, network }: UnmanagedBalance,
  tokenBalances: ReadonlyArray<TokenBalance> | null
) =>
  tokenBalances !== null &&
  !tokenBalances.some(
    ({ amount, token }) =>
      token.network === network &&
      token.address !== undefined &&
      addressIdentity(token.address) ===
        addressIdentity(balance.tokenAddress) &&
      amount.gte(balance.balance)
  );

/**
 * The way out of a closed market: repaying the whole debt, or withdrawing the
 * whole supply once it backs no debt. Null where there is none: the API offers
 * no such action, or the balance is as last read. Without the market there is
 * no risk to project; neither action can add any.
 */
export const prepareClosedMarketExit = ({
  address,
  tokenBalances,
  unmanaged,
}: {
  readonly address: WalletAddress;
  /** Null while unknown. */
  readonly tokenBalances: ReadonlyArray<TokenBalance> | null;
  readonly unmanaged: UnmanagedBalance;
}): BorrowReview | null => {
  const { balance, integration, market, network, upToDate } = unmanaged;
  if (market !== "closed" || !upToDate || !balance.balance.gt(0)) return null;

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
        warnings: exceedsWallet(unmanaged, tokenBalances)
          ? ["AmountExceedsWalletBalance"]
          : [],
      },
    };
  }

  const withdraw = balance.pendingActions.find(
    ({ type }) => type === "withdraw"
  );
  if (withdraw === undefined || unmanaged.backsDebt) return null;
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
      warnings: [],
    },
  };
};
