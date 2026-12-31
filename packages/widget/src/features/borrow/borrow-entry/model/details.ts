import type BigNumber from "bignumber.js";
import type { TFunction } from "i18next";

import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import type { Integration } from "../../../../domain/borrow/integration.ts";
import { deriveMarketRiskLimits } from "../../../../domain/borrow/market-risk.ts";
import {
  getBorrowMarketPairLabel,
  type Market,
} from "../../../../domain/borrow/market.ts";
import { classifyRiskBand } from "../../../../domain/borrow/risk-band.ts";
import { formatNetworkName } from "../../../../shared/lib/formatters.ts";
import {
  formatFigureChange,
  formatPercent,
  formatRoundedPercent,
  formatTokenAmount,
  formatUsd,
  unavailableFigure,
} from "../../../../shared/lib/number-format.ts";
import {
  formatBorrowProviderName,
  formatHealthFactor,
  formatLtv,
} from "../../../borrow-presentation/index.ts";
import {
  type LtvMeter,
  type RiskValueTone,
  riskValueTone,
  toLtvMeter,
} from "../../../borrow-transaction-flow/index.ts";
import type { BorrowFormProjection } from "./borrow-entry.ts";

type BorrowDetailsRow = {
  readonly id: string;
  readonly label: string;
  /** How the value reads: in its risk band, or plain. */
  readonly tone?: RiskValueTone;
  readonly value: string;
  /** The value as a thin gauge under the row: the projected LTV. */
  readonly meter?: LtvMeter;
  /** Context under the row, such as why its value is unavailable. */
  readonly caption?: string;
  /** The logo of what the value names, such as the provider's. */
  readonly logo?: { readonly name: string; readonly src?: string | undefined };
};

type BorrowMetricCard = {
  readonly id: string;
  readonly label: string;
  readonly subValue?: string;
  readonly value: string;
};

export const getBorrowDetailsModel = ({
  collateralToken,
  integration,
  locale,
  market,
  networkLogo = null,
  projection,
  projectedMaxLtv,
  t,
}: {
  readonly collateralToken: CollateralToken | null;
  readonly integration: Integration | null;
  readonly locale: string;
  readonly market: Market;
  /** The market network's logo, as the host maps it; `null` hides it. */
  readonly networkLogo?: string | null;
  readonly projection?: BorrowFormProjection | undefined;
  /**
   * The max LTV a captured flow projected, such as Review's, as the
   * projection would read it.
   */
  readonly projectedMaxLtv?: BigNumber | undefined;
  readonly t: TFunction;
}) => {
  const marketRisk = deriveMarketRiskLimits(market);
  const maxLtv =
    projectedMaxLtv ??
    projection?.maxLtv ??
    collateralToken?.maxLtv ??
    marketRisk.maxLtv;
  const metricCards: BorrowMetricCard[] = [
    {
      id: "borrow-apy",
      label: t("borrow.details.borrow_apy"),
      subValue: market.loanToken.symbol,
      value: formatRoundedPercent(market.borrowRate, locale),
    },
    {
      id: "max-ltv",
      label: t("borrow.details.max_ltv"),
      value: formatPercent(maxLtv, locale),
    },
  ];

  // The figures exist but can't be projected, such as when a token has no
  // price: say so rather than drop the rows.
  const projectionUnavailable = projection?.riskStatus === "unavailable";
  // The snapshot's risk can differ from a ratio of the rounded USD totals.
  // Use the same authoritative pair that travels to Review.
  const projectedLtv =
    projection?.riskStatus === "available" &&
    projection.projectedCollateralUsd?.gt(0)
      ? projection.projectedLtv
      : null;
  const ltvValue = formatFigureChange(
    formatLtv,
    projectedLtv === null
      ? null
      : { after: projectedLtv, before: projection?.currentLtv ?? null },
    locale
  );
  const healthFactor = projection?.projectedHealthFactor ?? null;
  const riskTone = riskValueTone(
    classifyRiskBand({
      healthFactor,
      ltv: projectedLtv,
      maxLtv,
    })
  );

  const changeUsd = (
    before: BigNumber | null | undefined,
    after: BigNumber | null | undefined
  ) =>
    formatFigureChange(
      formatUsd,
      after == null ? null : { after, before: before ?? null },
      locale
    ) ?? unavailableFigure;

  // LTV and health factor always show: "—" until they can be projected.
  const formRows: BorrowDetailsRow[] = [
    ltvValue === null || projectedLtv === null
      ? {
          id: "ltv",
          label: t("borrow.form.ltv_ratio"),
          value: unavailableFigure,
          ...(projectionUnavailable
            ? { caption: t("borrow.form.projection_unavailable") }
            : {}),
        }
      : {
          id: "ltv",
          label: t("borrow.form.ltv_ratio"),
          tone: riskTone,
          value: ltvValue,
          meter: toLtvMeter({
            locale,
            ltv: projectedLtv,
            maxLtv,
            t,
          }),
          ...(projection?.riskIsEstimate
            ? { caption: t("borrow.form.projection_estimate") }
            : {}),
        },
    {
      id: "max-ltv",
      label: t("borrow.details.max_ltv"),
      value: formatPercent(maxLtv, locale),
    },
    {
      id: "collateral-value",
      label: t("borrow.form.collateral_value"),
      value: changeUsd(
        projection?.existingCollateralUsd,
        projection?.projectedCollateralUsd
      ),
    },
    {
      id: "loan",
      label: t("borrow.form.loan"),
      value: changeUsd(
        projection?.existingDebtUsd,
        projection?.projectedDebtUsd
      ),
    },
    {
      id: "borrow-rate",
      label: t("borrow.form.borrow_rate"),
      value: formatRoundedPercent(market.borrowRate, locale),
    },
    {
      id: "health-factor",
      label: t("borrow.form.health_factor"),
      ...(healthFactor === null
        ? { value: unavailableFigure }
        : {
            tone: riskTone,
            value:
              formatFigureChange(
                formatHealthFactor,
                {
                  before: projection?.currentHealthFactor ?? null,
                  after: healthFactor,
                },
                locale
              ) ?? unavailableFigure,
          }),
    },
  ];

  const marketRows: BorrowDetailsRow[] = [
    {
      id: "total-supply",
      label: t("borrow.details.total_supply"),
      value: formatUsd(
        market.totalSupply.multipliedBy(market.loanTokenPriceUsd),
        locale
      ),
    },
    {
      id: "total-borrow",
      label: t("borrow.details.total_borrow"),
      value: formatUsd(
        market.totalBorrow.multipliedBy(market.loanTokenPriceUsd),
        locale
      ),
    },
    {
      id: "available-liquidity",
      label: t("borrow.details.available_liquidity"),
      value: `${formatTokenAmount(market.availableLiquidity, locale, "down")} ${
        market.loanToken.symbol
      }`,
    },
    {
      id: "utilization",
      label: t("borrow.details.utilization"),
      value: formatPercent(market.utilizationRate, locale),
    },
  ];

  const providerName = formatBorrowProviderName(
    integration?.name ?? market.integrationId
  );
  const networkName = formatNetworkName(market.network);
  const protocolRows: BorrowDetailsRow[] = [
    {
      id: "provider",
      label: t("borrow.details.provider"),
      logo: { name: providerName, src: integration?.metadata.logoURI },
      value: providerName,
    },
    {
      id: "network",
      label: t("borrow.details.network"),
      ...(networkLogo === null
        ? {}
        : { logo: { name: networkName, src: networkLogo } }),
      value: networkName,
    },
    {
      id: "market-type",
      label: t("borrow.details.market_type"),
      value: t(`borrow.market_type.${market.type}`),
    },
  ];

  return {
    formRows,
    marketRows,
    metricCards,
    protocolRows,
    title: collateralToken
      ? `${collateralToken.token.symbol} / ${market.loanToken.symbol}`
      : getBorrowMarketPairLabel(market),
  };
};
