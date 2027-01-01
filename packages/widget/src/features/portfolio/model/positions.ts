import type BigNumber from "bignumber.js";

import type { MarketPosition } from "../../../domain/borrow/market-position.ts";
import {
  classifyRiskBand,
  type RiskBand,
} from "../../../domain/borrow/risk-band.ts";
import type { EarnBalance } from "../../../domain/earn/balance.ts";
import { isCampaignRewardsBalance } from "../../../domain/earn/campaign-rewards.ts";
import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import { isEncryptedBalance } from "../../../domain/earn/confidential-vault.ts";
import type { TokenAmount } from "../../../domain/earn/denomination.ts";
import { getPositionHeadlineRate } from "../../../domain/earn/position-rate.ts";
import type { YieldRewardRate } from "../../../domain/earn/reward-rate.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import {
  getPositionAttention,
  type PositionAttention,
} from "../../../domain/portfolio/position-callout.ts";
import {
  type BalanceDataKey,
  getEarningPositionBalances,
  getHeldValidators,
  getPositionValueTotal,
  getTokenSumsUsd,
  type PositionData,
  type PositionTokenSum,
  type PositionValidators,
  unpricedBalances,
} from "../../../domain/portfolio/positions.ts";
import type { YieldActionSupport } from "../../../services/wallet/yield-action-support.ts";

/**
 * One balance group of an Earn position, with what it asks of the user
 * (`PositionAttention`).
 */
export type PositionItem = PositionAttention & {
  readonly integrationId: YieldId;
  readonly balancesWithAmount: EarnBalance[];
  readonly allBalances: EarnBalance[];
  readonly balanceId: BalanceDataKey;
  readonly pointsRewardTokenBalances: ReadonlyArray<EarnBalance>;
  /** The rate the balances endpoint gives the wallet's position, if any. */
  readonly rewardRate: YieldRewardRate | null;
  /** Whether any balance earns the rate; without one, the row shows none. */
  readonly hasEarningBalances: boolean;
  /**
   * Every balance with an amount: one sum in the primary Value Token when all
   * are priced, else one per Value Token.
   */
  readonly total: ReadonlyArray<PositionTokenSum>;
} & (
    | { readonly type: "validators"; readonly validators: PositionValidators }
    | { readonly type: "default" }
  );

/**
 * Each position's rows, in Manage order. What a row asks of the user leaves out
 * the actions `support` says the wallet can't sign, and a locked balance
 * offering nothing else: its page doesn't offer them either.
 */
export const toPositionItems = (
  positions: ReadonlyMap<YieldId, PositionData>,
  prioritizePendingClaims: boolean,
  support: Pick<YieldActionSupport, "pendingAction">
): PositionItem[] => {
  const rows = [...positions.values()].reduce<PositionItem[]>(
    (items, position) => {
      for (const [balanceId, value] of position.balanceData) {
        const balancesWithAmount = value.balances.filter((balance) => {
          const amount = exactDecimal(balance.amount);
          return (
            isEncryptedBalance(balance) || (!amount.isZero() && !amount.isNaN())
          );
        });

        if (balancesWithAmount.length === 0) continue;

        const asking = balancesWithAmount.map((balance) => ({
          balance,
          signable: balance.pendingActions.filter(({ type }) =>
            support.pendingAction(
              { id: position.yieldId, network: balance.token.network },
              type
            )
          ),
        }));

        items.push({
          ...value,
          ...getPositionAttention({
            // Unpaid campaign rewards pay out on their own; nothing to unlock.
            balanceTypes: asking
              .filter(
                ({ balance, signable }) =>
                  !isCampaignRewardsBalance(balance) &&
                  (signable.length > 0 || balance.pendingActions.length === 0)
              )
              .map(({ balance }) => balance.type),
            pendingActions: asking.flatMap(({ balance, signable }) =>
              signable.map(({ type }) => ({ type, balance }))
            ),
          }),
          integrationId: position.yieldId,
          rewardRate: position.rewardRate ?? null,
          balancesWithAmount,
          balanceId,
          allBalances: value.balances,
          total: getPositionValueTotal(balancesWithAmount),
          hasEarningBalances:
            getEarningPositionBalances(balancesWithAmount).length > 0,
          pointsRewardTokenBalances: balancesWithAmount.filter(
            (balance) => !!balance.token.isPoints
          ),
        });
      }

      return items;
    },
    []
  );

  return toManageOrder(rows, prioritizePendingClaims);
};

/**
 * The rate a position leads with, in its row of the positions list, their
 * average and its page alike: its Position Reward Rate. `getShownCampaign`
 * is asked only of a balance rate with a campaign part.
 */
export const getPositionItemRate = (
  position: PositionItem,
  yieldRewardRate: YieldRewardRate,
  getShownCampaign: () => YieldCampaign | null
) =>
  getPositionHeadlineRate({
    balanceRewardRate: position.rewardRate,
    getShownCampaign,
    validators:
      position.type === "validators"
        ? getHeldValidators(position.balancesWithAmount)
        : null,
    yieldRewardRate,
  });

/** A position that asks something of the user: an action or a claim. */
export const positionNeedsAction = (item: PositionItem) =>
  item.requiredAction !== null || item.hasPendingClaimRewards;

/**
 * Sorts by rank, lowest first, then by USD value, largest first. The sort is
 * stable, so equal positions keep the API's order. Values are computed once.
 */
const sortByManageOrder = <A>(
  items: ReadonlyArray<A>,
  rank: (item: A) => number,
  valueUsd: (item: A) => BigNumber
): A[] =>
  items
    .map((item) => ({ item, rank: rank(item), valueUsd: valueUsd(item) }))
    .sort((a, b) => a.rank - b.rank || (b.valueUsd.comparedTo(a.valueUsd) ?? 0))
    .map(({ item }) => item);

/**
 * Manage order: positions that ask for action first, a Host Profile that
 * prioritizes claims putting those ahead of them, then by USD value.
 */
const toManageOrder = (
  items: ReadonlyArray<PositionItem>,
  prioritizePendingClaims: boolean
): PositionItem[] =>
  sortByManageOrder(
    items,
    (item) => {
      if (prioritizePendingClaims && item.hasPendingClaimRewards) return 0;
      return positionNeedsAction(item) ? 1 : 2;
    },
    (item) => getTokenSumsUsd(item.total)
  );

/** What Manage orders a borrow position by: its risk and supplied value. */
type BorrowManageFigures = {
  readonly metrics: Pick<MarketPosition["metrics"], "totalSuppliedUsd">;
  readonly risk: Pick<MarketPosition["risk"], "current">;
};

/** A borrow position's risk band now; null without debt or risk figures. */
export const getBorrowPositionRiskBand = ({
  risk: { current },
}: Pick<BorrowManageFigures, "risk">): RiskBand | null =>
  current && classifyRiskBand(current);

/** A borrow position in the caution or danger band: it asks for action. */
export const isBorrowPositionAtRisk = (
  position: Pick<BorrowManageFigures, "risk">
) => {
  const band = getBorrowPositionRiskBand(position);
  return band === "caution" || band === "danger";
};

const borrowRiskRank = {
  danger: 0,
  caution: 1,
  safe: 2,
} as const satisfies Record<RiskBand, number>;

/**
 * Borrow positions in Manage order: danger first, then caution, then by
 * supplied USD value, largest first.
 */
export const toBorrowManageOrder = <P extends BorrowManageFigures>(
  positions: ReadonlyArray<P>
): P[] =>
  sortByManageOrder(
    positions,
    (position) => {
      const band = getBorrowPositionRiskBand(position);
      return band === null ? borrowRiskRank.safe : borrowRiskRank[band];
    },
    (position) => position.metrics.totalSuppliedUsd
  );

/** What a row shows of its total: its amounts, and the USD value beside them. */
export type PositionTotalDisplay = Readonly<{
  /** The total in its tokens; none when its USD value says it all. */
  readonly amounts: ReadonlyArray<TokenAmount>;
  /** The positive USD value of what is priced. */
  readonly amountUsd: BigNumber | null;
}>;

/**
 * A single sum shows its amount beside its USD value; several sums in
 * different tokens show only their USD total, unless it leaves a balance out
 * for want of a price: then every amount shows, the USD value beside.
 */
export const toPositionTotalDisplay = ({
  balancesWithAmount,
  total,
}: Pick<
  PositionItem,
  "balancesWithAmount" | "total"
>): PositionTotalDisplay => {
  const amountUsd = getTokenSumsUsd(total);
  return {
    amounts:
      total.length === 1 || unpricedBalances(balancesWithAmount).length > 0
        ? total
        : [],
    amountUsd: amountUsd.isGreaterThan(0) ? amountUsd : null,
  };
};
