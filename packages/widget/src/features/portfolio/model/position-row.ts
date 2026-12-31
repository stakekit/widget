import type { TFunction } from "i18next";

import type { UnmanagedBalance } from "../../../domain/borrow/borrow-positions.ts";
import {
  deriveMarketPositionOverview,
  type MarketPosition,
} from "../../../domain/borrow/market-position.ts";
import {
  type BorrowNetworkToken,
  toBorrowNetworkToken,
} from "../../../domain/borrow/token.ts";
import type { YieldCampaign } from "../../../domain/earn/campaign.ts";
import { hasEncryptedBalance } from "../../../domain/earn/confidential-vault.ts";
import {
  type EarnValidator,
  validatorDisplayName,
} from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getPositionCallout,
  type InactiveValidatorStatus,
  type PositionCallout,
  toInactiveValidatorStatus,
} from "../../../domain/portfolio/position-callout.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { PositionYield } from "../../../queries/earn-positions/earn-positions.ts";
import { formatViaProviders } from "../../../shared/lib/formatters.ts";
import {
  formatPercent,
  formatRewardRatePercent,
  formatTokenAmount,
  formatTokenAmountWithSymbol,
  formatUsd,
  unavailableFigure,
  withFigureUnit,
} from "../../../shared/lib/number-format.ts";
import {
  type CampaignRowBadgeTone,
  getCampaignRowModel,
  type PositionCampaignRow,
} from "../../campaigns/index.ts";
import { formatPositionCallout } from "./position-callout.ts";
import {
  getBorrowPositionRiskBand,
  getPositionItemRate,
  type PositionItem,
  toPositionTotalDisplay,
} from "./positions.ts";

/** A provider a position's row names: a validator, or the Yield's provider. */
type PositionRowProvider = Readonly<{
  name: string;
  status?: EarnValidator["status"];
}>;

/**
 * Who a position earns through: its validators, else the Yield's provider;
 * nobody known without either.
 */
const positionRowProviders = (
  item: PositionItem,
  integrationData: EarnYieldWithProvider | null
): ReadonlyArray<PositionRowProvider> => {
  const validators = item.type === "validators" ? item.validators : [];
  const values = [...validators.values()];
  if (values.length === 0) {
    if (integrationData === null) return [];
    return [
      {
        name: integrationData.provider?.name ?? integrationData.metadata.name,
      },
    ];
  }
  return values.map((validator) => ({
    name: validatorDisplayName(validator),
    status: validator.status,
  }));
};

/** The primary Value Token, else the first held, for one paid in points. */
export const positionToken = (item: PositionItem): Token | undefined =>
  item.total[0]?.token ?? item.balancesWithAmount[0]?.token;

/** The row's one status, the most pressing first. */
type PositionRowStatus = Readonly<{
  text: string;
  tone: "warning" | "info";
  icon:
    | "ArrowDownIcon"
    | "LockIcon"
    | "WarningIcon"
    | "GiftIcon"
    | "HistoryIcon";
}>;

/**
 * How each status a row calls out reads. Every status that asks something of
 * the user, rewards to claim among them, shares the warning tone the Manage
 * tab's count wears; work already under way is info.
 */
const calloutLook = {
  readyToWithdraw: { tone: "warning", icon: "ArrowDownIcon" },
  readyToUnlock: { tone: "warning", icon: "LockIcon" },
  lockedBalance: { tone: "warning", icon: "LockIcon" },
  actionRequired: { tone: "warning", icon: "WarningIcon" },
  validatorsJailed: { tone: "warning", icon: "WarningIcon" },
  validatorsInactive: { tone: "warning", icon: "WarningIcon" },
  rewardsToClaim: { tone: "warning", icon: "GiftIcon" },
  inProgress: { tone: "info", icon: "HistoryIcon" },
} as const satisfies Record<PositionCallout, Omit<PositionRowStatus, "text">>;

/** How a row presents in its Layout. */
export type PositionRowPresentation = Readonly<{
  /** Whether an unpriced or unloaded amount renders a "—" placeholder. */
  showsMissingAmountPlaceholder: boolean;
  /** Whether the row shows the Position Reward Rate next to the amount. */
  showsRewardRate: boolean;
}>;

/** An Earn position's row as it shows, once its Yield settled. */
export type EarnPositionRow = Readonly<{
  title: string;
  subtitle: string | undefined;
  status: PositionRowStatus | undefined;
  /** The rate as shown with its type, and whether it is a gain. */
  rewardRate: Readonly<{ text: string; isPositive: boolean }> | undefined;
  value: string | undefined;
  subvalue: string | undefined;
  details: ReadonlyArray<Readonly<{ label: string; value: string }>>;
  /** The yield runs a Campaign, or the wallet earned in one: its badge. */
  campaignBadge: Readonly<{ label: string; tone: CampaignRowBadgeTone }> | null;
  /** Says the figures are as last read; none for a position read now. */
  notUpToDate: string | undefined;
}>;

/**
 * An Earn position's row from its Yield: null until the Yield loads. When the
 * Yield can't be read, the row goes by the position's token.
 * `rateTypeLabel` names a rate type ("APY"); `shownCampaign` is the
 * Campaign the Yield shows, asked only of a balance rate with a campaign
 * part; `campaignRow` the Yield's Campaign as its row shows it.
 */
export const earnPositionRow = ({
  item,
  positionYield,
  upToDate,
  shownCampaign,
  campaignRow,
  presentation,
  rateTypeLabel,
  t,
  locale,
}: Readonly<{
  item: PositionItem;
  positionYield: PositionYield;
  /** False when the position is as last read. */
  upToDate: boolean;
  shownCampaign: YieldCampaign | null;
  campaignRow: PositionCampaignRow | null;
  presentation: PositionRowPresentation;
  rateTypeLabel: (rateType: string) => string;
  t: TFunction;
  locale: string;
}>): EarnPositionRow | null => {
  if (positionYield._tag === "Loading") return null;
  const integrationData =
    positionYield._tag === "Known" ? positionYield.yieldDto : null;
  const providers = positionRowProviders(item, integrationData);
  const inactiveValidator: InactiveValidatorStatus | null =
    toInactiveValidatorStatus(providers);
  const callout = getPositionCallout({ attention: item, inactiveValidator });
  const campaign =
    campaignRow && integrationData
      ? getCampaignRowModel(campaignRow, integrationData.token, t, locale)
      : null;

  // Only a positive rate reads in the success tone, not zero or an unknown
  // rate; a row with nothing earning shows no rate. It is the rate the
  // position's page leads with.
  const rewardRate = (() => {
    if (
      integrationData === null ||
      !presentation.showsRewardRate ||
      !item.hasEarningBalances
    ) {
      return undefined;
    }
    const { rate, rateType } = getPositionItemRate(
      item,
      integrationData.rewardRate,
      () => shownCampaign
    );
    return {
      text: withFigureUnit(
        formatRewardRatePercent(rate, locale),
        rateTypeLabel(rateType ?? "")
      ),
      isPositive: rate.isGreaterThan(0),
    };
  })();

  const values = earnPositionValues({
    item,
    showsMissingAmountPlaceholder: presentation.showsMissingAmountPlaceholder,
    t,
    locale,
  });

  const subtitle =
    integrationData === null
      ? t("positions.details_unavailable")
      : formatViaProviders(
          providers.map(({ name }) => name),
          t
        );

  return {
    title:
      integrationData?.metadata.name ??
      positionToken(item)?.symbol ??
      item.integrationId,
    subtitle,
    status:
      callout === null
        ? undefined
        : { text: formatPositionCallout(callout, t), ...calloutLook[callout] },
    rewardRate,
    ...values,
    details: [
      // A yield's rewards belong to the whole position, so a position split
      // by validator badges every row but shows the earned line on none.
      ...(campaign?.line && item.type !== "validators" ? [campaign.line] : []),
      ...item.pointsRewardTokenBalances.map((balance) => ({
        label: balance.token.symbol,
        value: formatTokenAmount(balance.amount, locale, "down"),
      })),
    ],
    campaignBadge: campaign
      ? { label: t("campaign.label"), tone: campaign.badgeTone }
      : null,
    notUpToDate: upToDate ? undefined : t("positions.not_up_to_date"),
  };
};

/**
 * The row's figures: the total and its USD estimate, or a placeholder. A
 * row is narrow: from 1,000,000 the amount shows compactly, as its USD value
 * does; Position Details shows it in full. Several tokens show their USD
 * total as the amount itself, while all of them have a price. A balance still
 * hidden counts zero, so a position reads as hidden only when all of it is.
 */
const earnPositionValues = ({
  item,
  showsMissingAmountPlaceholder,
  t,
  locale,
}: Readonly<{
  item: PositionItem;
  showsMissingAmountPlaceholder: boolean;
  t: TFunction;
  locale: string;
}>): Readonly<{ value: string | undefined; subvalue: string | undefined }> => {
  const sums = item.total.filter((sum) => sum.amount.isGreaterThan(0));
  if (sums.length === 0 && hasEncryptedBalance(item.balancesWithAmount)) {
    return { value: t("shared.confidential.hidden"), subvalue: undefined };
  }
  const total = toPositionTotalDisplay({
    balancesWithAmount: item.balancesWithAmount,
    total: sums,
  });
  if (total.amounts.length > 0) {
    return {
      value: total.amounts
        .map((amount) => formatTokenAmountWithSymbol(amount, locale))
        .join(" · "),
      subvalue: total.amountUsd
        ? `≈ ${formatUsd(total.amountUsd, locale)}`
        : undefined,
    };
  }
  if (total.amountUsd) {
    return { value: formatUsd(total.amountUsd, locale), subvalue: undefined };
  }
  return {
    value: showsMissingAmountPlaceholder ? unavailableFigure : undefined,
    subvalue: undefined,
  };
};

/** A borrow integration's name without its trailing "Borrow". */
const borrowProviderName = (providerName: string) =>
  providerName.replace(/\s+borrow$/iu, "");

/** A borrow position's row. */
export type BorrowPositionRow = Readonly<{
  title: string;
  subtitle: string;
  headerToken: BorrowNetworkToken;
  /** Its risk: shown in the caution and danger bands only. */
  status:
    | Readonly<{
        text: string;
        tone: "warning" | "danger";
        icon: "WarningIcon";
      }>
    | undefined;
  borrowApy: string;
  value: string;
  subvalue: string;
  /** Says the figures are as last read; none for a position read now. */
  notUpToDate: string | undefined;
}>;

export const borrowPositionRow = ({
  position,
  t,
  locale,
}: Readonly<{
  position: MarketPosition;
  t: TFunction;
  locale: string;
}>): BorrowPositionRow => {
  const debtBalance = position.balances.debt;
  const overview = deriveMarketPositionOverview(position);
  const band = getBorrowPositionRiskBand(position);
  const status = (() => {
    if (band === "danger") {
      return {
        text: t("borrow.risk.alert.danger_title"),
        tone: "danger" as const,
        icon: "WarningIcon" as const,
      };
    }
    if (band === "caution") {
      return {
        text: t("borrow.risk.alert.caution_title"),
        tone: "warning" as const,
        icon: "WarningIcon" as const,
      };
    }
    return undefined;
  })();

  return {
    title: overview.title,
    subtitle: t("positions.via", {
      providerName: borrowProviderName(position.integration.name),
    }),
    headerToken: toBorrowNetworkToken({
      network: position.market.network,
      token: overview.headerToken,
    }),
    status,
    borrowApy: formatPercent(position.metrics.borrowApy, locale),
    value: debtBalance
      ? `${formatTokenAmount(debtBalance.balance, locale, "up")} ${debtBalance.tokenSymbol}`
      : formatUsd(position.metrics.totalSuppliedUsd.toString(), locale),
    subvalue: debtBalance
      ? `${formatPercent(overview.currentLtv, locale)} ${t(
          "borrow.position_details.ltv"
        )} · ${formatUsd(
          debtBalance.balanceUsd.toString(),
          locale
        )} ${t("borrow.position_details.debt").toLowerCase()}`
      : t("borrow.position_details.supplied"),
    notUpToDate: position.upToDate ? undefined : t("positions.not_up_to_date"),
  };
};

/** A balance without its market, as its row shows it. */
export const unmanagedBalanceRow = ({
  unmanaged,
  t,
  locale,
}: Readonly<{
  unmanaged: UnmanagedBalance;
  t: TFunction;
  locale: string;
}>) => {
  const { balance, integration, market, side, upToDate } = unmanaged;
  return {
    title: balance.tokenSymbol,
    subtitle: t("positions.via", {
      providerName: borrowProviderName(integration.name),
    }),
    value: `${formatTokenAmount(balance.balance, locale, side === "debt" ? "up" : "down")} ${balance.tokenSymbol}`,
    subvalue: `${formatUsd(balance.balanceUsd.toString(), locale)} ${t(
      side === "debt"
        ? "borrow.position_details.debt"
        : "borrow.position_details.supplied"
    ).toLowerCase()}`,
    note:
      market === "closed" && unmanaged.side === "supply" && unmanaged.backsDebt
        ? t("positions.market_closed_repay_first")
        : t(`positions.market_${market}`),
    notUpToDate: upToDate ? undefined : t("positions.not_up_to_date"),
  };
};
