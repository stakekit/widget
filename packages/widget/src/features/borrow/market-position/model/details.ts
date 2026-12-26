import type BigNumber from "bignumber.js";
import type { TFunction } from "i18next";

import type { TokenAddress } from "../../../../domain/borrow/ids.ts";
import {
  deriveMarketPositionOverview,
  type MarketPosition,
} from "../../../../domain/borrow/market-position.ts";
import { deriveMarketRiskLimits } from "../../../../domain/borrow/market-risk.ts";
import type { BorrowPositionActionKey } from "../../../../domain/borrow/position-action-key.ts";
import {
  classifyRiskBand,
  liquidationPriceDrop,
  type RiskBand,
} from "../../../../domain/borrow/risk-band.ts";
import { toBorrowNetworkToken } from "../../../../domain/borrow/token.ts";
import { formatNetworkName } from "../../../../shared/lib/formatters.ts";
import {
  formatPercent,
  formatRoundedPercent,
  formatTokenAmount,
  formatUsd,
  unavailableFigure,
} from "../../../../shared/lib/number-format.ts";
import {
  formatBorrowProviderName,
  formatHealthFactor,
} from "../../../borrow-presentation/index.ts";
import {
  type RiskValueTone,
  riskValueTone,
} from "../../../borrow-transaction-flow/index.ts";
import type {
  BorrowPositionPendingActionContext,
  BorrowWithdrawTokenOption,
} from "../../action-preparation/index.ts";

/** A figure beside the net worth in the position's summary. */
type BorrowPositionSummaryMetric = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  /** A risk figure's tone: the position's risk band. */
  readonly tone?: RiskValueTone;
};

/**
 * The alert a position at risk of liquidation raises: a warning in caution,
 * danger in danger, with Repay as its way out.
 */
export type BorrowPositionRiskAlert = {
  readonly tone: "warning" | "danger";
  readonly title: string;
  readonly body: string;
};

const getRiskAlert = ({
  band,
  healthFactor,
  locale,
  t,
}: {
  readonly band: RiskBand | null;
  readonly healthFactor: BigNumber | null;
  readonly locale: string;
  readonly t: TFunction;
}): BorrowPositionRiskAlert | null => {
  if (band === null || band === "safe") return null;

  const drop =
    healthFactor === null ? null : liquidationPriceDrop(healthFactor);
  const getBody = () => {
    if (drop === null) return t("borrow.risk.alert.near_max_ltv");
    if (drop.isZero()) return t("borrow.risk.alert.liquidatable");
    return t("borrow.risk.alert.price_drop", {
      drop: formatPercent(drop, locale),
    });
  };

  return {
    tone: band === "danger" ? "danger" : "warning",
    title: t(`borrow.risk.alert.${band}_title`),
    body: getBody(),
  };
};

type BorrowPositionDetailRow = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
};

export type BorrowPositionAction = {
  readonly id: BorrowPositionActionKey;
  readonly label: string;
  readonly pendingContext: BorrowPositionPendingActionContext;
  readonly type:
    | "disableCollateral"
    | "enableCollateral"
    | "repay"
    | "withdraw";
};

type BorrowPositionActionDescriptor = Omit<BorrowPositionAction, "label">;

/**
 * The market's own terms for a supplied token; none for one it no longer
 * takes, such as a frozen reserve. The API advertises such a token's
 * withdrawal and then refuses it, so it isn't offered.
 */
const collateralTokenOf = (position: MarketPosition, address: TokenAddress) =>
  position.market.collateralTokens.find(
    (candidate) => candidate.token.address === address
  );

const getBorrowWithdrawTokenOptions = (
  position: MarketPosition
): BorrowWithdrawTokenOption[] =>
  position.actions.supply.flatMap((action) => {
    if (action.type !== "withdraw") {
      return [];
    }

    const supplyBalance = position.balances.supply.find(
      (balance) => balance.tokenAddress === action.args.tokenAddress
    );
    const collateralToken = collateralTokenOf(
      position,
      action.args.tokenAddress
    );

    if (!supplyBalance || !collateralToken) {
      return [];
    }

    return [
      {
        action,
        availableAmount: supplyBalance.balance,
        collateralToken,
        supplyBalance,
      },
    ];
  });

export const getBorrowPositionActions = ({
  position,
  t,
}: {
  readonly position: MarketPosition;
  readonly t: TFunction;
}): BorrowPositionAction[] =>
  getBorrowPositionActionDescriptors(position).map((action) => ({
    ...action,
    label: t(`borrow.position_details.actions.${action.type}`),
  }));

export const getBorrowPositionActionDescriptors = (
  position: MarketPosition
): BorrowPositionActionDescriptor[] => {
  const actions: BorrowPositionActionDescriptor[] = [];

  for (const action of position.actions.debt) {
    if (action.type !== "repay" || !position.balances.debt) {
      continue;
    }

    actions.push({
      id: `${action.type}-${action.args.tokenAddress}`,
      pendingContext: {
        action,
        debtBalance: position.balances.debt,
        position,
        type: "repay",
      },
      type: "repay",
    });
  }

  const withdrawTokens = getBorrowWithdrawTokenOptions(position);
  const defaultWithdrawToken = withdrawTokens[0];
  if (defaultWithdrawToken) {
    actions.push({
      id: "withdraw",
      pendingContext: {
        position,
        tokens: withdrawTokens,
        type: "withdraw",
      },
      type: "withdraw",
    });
  }

  for (const action of position.actions.supply) {
    const supplyBalance = position.balances.supply.find(
      (balance) => balance.tokenAddress === action.args.tokenAddress
    );

    if (!supplyBalance) {
      continue;
    }

    if (action.type === "withdraw") {
      continue;
    }

    if (
      action.type === "enableCollateral" ||
      action.type === "disableCollateral"
    ) {
      actions.push({
        id: `${action.type}-${action.args.tokenAddress}`,
        pendingContext: {
          action,
          position,
          supplyBalance,
          type: action.type,
        },
        type: action.type,
      });
    }
  }

  return actions;
};

type BorrowPositionCollateralItem = ReturnType<
  typeof getBorrowPositionDetailsModel
>["collateralItems"][number];

/**
 * Resolves the configurable action that toggles a collateral row, so the list
 * renders a switch only when the position actually offers that action.
 */
export const findBorrowCollateralToggleAction = ({
  actions,
  item,
}: {
  readonly actions: ReadonlyArray<BorrowPositionAction>;
  readonly item: BorrowPositionCollateralItem;
}): BorrowPositionAction | null => {
  const toggle = item.collateralToggleAction;

  if (!toggle) {
    return null;
  }

  return (
    actions.find(
      (action) =>
        action.type === toggle.action.type &&
        action.pendingContext.type === toggle.action.type &&
        action.pendingContext.supplyBalance.tokenAddress ===
          toggle.supplyBalance.tokenAddress
    ) ?? null
  );
};

export const getBorrowPositionDetailsModel = ({
  locale,
  position,
  t,
}: {
  readonly locale: string;
  readonly position: MarketPosition;
  readonly t: TFunction;
}) => {
  const debtBalance = position.balances.debt;
  const supplyBalances = position.balances.supply;
  const overview = deriveMarketPositionOverview(position);
  const currentRisk = position.risk.current;
  const currentLtv = overview.currentLtv;
  const healthFactor = currentRisk?.healthFactor ?? null;
  const marketRisk = deriveMarketRiskLimits(position.market);
  const maxLtv = currentRisk?.maxLtv ?? marketRisk.maxLtv;
  const liquidationThreshold =
    currentRisk?.liquidationThreshold ?? marketRisk.liquidationThreshold;
  // One band for the LTV, its meter and the health factor.
  const riskBand = classifyRiskBand({ healthFactor, ltv: currentLtv, maxLtv });
  const riskTone = riskValueTone(riskBand);
  const summaryMetrics: BorrowPositionSummaryMetric[] = [
    {
      id: "debt",
      label: t("borrow.position_details.debt"),
      value: formatUsd(position.metrics.totalBorrowedUsd, locale),
    },
    ...(healthFactor === null
      ? []
      : [
          {
            id: "health-factor",
            label: t("borrow.position_details.health_factor"),
            value: formatHealthFactor(healthFactor, locale),
            tone: riskTone,
          },
        ]),
  ];
  // The summary's loan to value gauge marks the liquidation threshold; without
  // a loan to value there is no gauge, so the details carry it.
  const detailRows: BorrowPositionDetailRow[] = [
    ...(debtBalance
      ? [
          {
            id: "borrowed",
            label: t("borrow.position_details.borrowed"),
            value: `${formatTokenAmount(debtBalance.balance, locale, "up")} ${debtBalance.tokenSymbol}`,
          },
        ]
      : []),
    {
      id: "borrow-apy",
      label: t("borrow.details.borrow_apy"),
      value:
        position.metrics.borrowApy === null
          ? unavailableFigure
          : formatRoundedPercent(position.metrics.borrowApy, locale),
    },
    {
      id: "market-type",
      label: t("borrow.details.market_type"),
      value: t(`borrow.market_type.${position.market.type}`),
    },
    {
      id: "max-ltv",
      label: t("borrow.details.max_ltv"),
      value: formatPercent(maxLtv, locale),
    },
    ...(currentLtv === null
      ? [
          {
            id: "liquidation-threshold",
            label: t("borrow.position_details.liquidation_threshold"),
            value: formatPercent(liquidationThreshold, locale),
          },
        ]
      : []),
    {
      id: "liquidation-penalty",
      label: t("borrow.position_details.liquidation_penalty"),
      value: formatPercent(marketRisk.liquidationPenalty, locale),
    },
  ];
  const collateralItems = supplyBalances.map((balance) => {
    const collateralToken = collateralTokenOf(position, balance.tokenAddress);
    const collateralToggleAction = balance.pendingActions.find(
      (action) =>
        action.type === "enableCollateral" ||
        action.type === "disableCollateral"
    );

    return {
      balance: `${formatTokenAmount(balance.balance, locale, "down")} ${balance.tokenSymbol}`,
      balanceUsd: formatUsd(balance.balanceUsd, locale),
      collateralToggleAction:
        collateralToggleAction && collateralToken
          ? ({
              action: collateralToggleAction,
              collateralToken,
              supplyBalance: balance,
            } as const)
          : null,
      id: balance.tokenAddress,
      isCollateral: balance.isCollateral,
      label: balance.tokenSymbol,
      supplyRate: t("borrow.position_details.collateral_supply_rate", {
        rate: formatRoundedPercent(balance.apy, locale),
      }),
      /** Says a withdrawal the API advertises isn't possible here; else null. */
      withdrawUnavailable:
        collateralToken === undefined &&
        balance.pendingActions.some((action) => action.type === "withdraw")
          ? t("borrow.position_details.withdraw_unavailable", {
              symbol: balance.tokenSymbol,
            })
          : null,
    };
  });

  return {
    collateralItems,
    currentLtv,
    detailRows,
    headerToken: toBorrowNetworkToken({
      network: position.market.network,
      token: overview.headerToken,
    }),
    healthFactor,
    liquidationThreshold,
    maxLtv,
    networkName: formatNetworkName(position.market.network),
    riskBand,
    riskAlert: getRiskAlert({ band: riskBand, healthFactor, locale, t }),
    providerName: formatBorrowProviderName(position.integration.name),
    summary: {
      value: formatUsd(position.metrics.netWorthUsd, locale),
      subvalue: t("borrow.position_details.net_worth_caption", {
        collateral: formatUsd(position.metrics.totalCollateralUsd, locale),
      }),
      metrics: summaryMetrics,
    },
    title: overview.title,
  };
};

/** What a market position's page shows of it. */
export type BorrowPositionDetailsModel = ReturnType<
  typeof getBorrowPositionDetailsModel
>;
