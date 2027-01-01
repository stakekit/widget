import type { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import {
  formatPercent,
  formatUsd,
  unavailableFigure,
} from "../../../shared/lib/number-format.ts";
import { Card, Metric, Skeleton, Stack, Text } from "../../../ui/index.ts";
import {
  describeLeftOut,
  type ManageSummary as Summary,
  type SummaryValue,
} from "../model/summary.ts";

type Copy = Readonly<{ t: TFunction; locale: string }>;

/**
 * A Manage summary figure: the label above its value, or a loader. A positive
 * rate or claimable amount reads in `success`, other figures neutral. A rate
 * of zero or an unknown figure reads "—"; one unknown because a position
 * source failed says it is partial.
 */
const SummaryMetric = <M>(
  h: Html.H<M>,
  { t, locale }: Copy,
  {
    claimable = false,
    label,
    figure,
    isPartial,
    kind,
    size = "default",
  }: Readonly<{
    /** An amount the user can claim, such as rewards. */
    claimable?: boolean;
    label: string;
    figure: SummaryValue;
    /** A position source failed, so an unknown figure is a partial one. */
    isPartial: boolean;
    /** A USD amount, or a percent given in whole percents, such as 4.2. */
    kind: "usd" | "percent";
    /** `lead` for the summary's lead figure. */
    size?: "default" | "lead";
  }>
) => {
  if (figure._tag === "Loading") {
    return Metric(h, {
      label,
      size,
      value: Skeleton(h, { shape: "rect", height: "sm", width: "half" }),
    });
  }
  if (figure._tag === "Unavailable") {
    return Metric(h, {
      label,
      size,
      value: unavailableFigure,
      caption: isPartial ? t("portfolio.summary.partial") : undefined,
    });
  }

  const { value } = figure;
  if (kind === "usd") {
    return Metric(h, {
      label,
      size,
      value: formatUsd(value, locale),
      valueTone: claimable && value.gt(0) ? "success" : "default",
    });
  }

  return value.gt(0)
    ? Metric(h, {
        label,
        value: formatPercent(value.dividedBy(100), locale),
        valueTone: "success",
      })
    : Metric(h, { label, value: unavailableFigure });
};

const summaryView = <M>(
  h: Html.H<M>,
  copy: Copy,
  summary: Summary,
  testId: string | undefined
) => {
  const { t } = copy;
  const { isPartial } = summary;
  const leftOut = describeLeftOut(summary.leftOut, t, copy.locale);
  return Stack(h, { gap: 8 }).children(
    Card(h, { padding: 12, testId }).children(
      Stack(h, {
        direction: "row",
        wrap: true,
        align: "center",
        justify: "between",
        gap: 16,
      }).children(
        SummaryMetric(h, copy, {
          kind: "usd",
          size: "lead",
          label: t("portfolio.summary.total_value"),
          figure: summary.totalValue,
          isPartial,
        }),
        Stack(h, { direction: "row", wrap: true, gap: 24 }).children(
          SummaryMetric(h, copy, {
            kind: "percent",
            label: t(
              "portfolio.summary.average_apy",
              summary.averageRateType === "apy"
                ? {}
                : { context: summary.averageRateType }
            ),
            figure: summary.averageRate,
            isPartial,
          }),
          SummaryMetric(h, copy, {
            claimable: true,
            kind: "usd",
            label: t("portfolio.summary.claimable_rewards"),
            figure: summary.claimableRewards,
            isPartial,
          }),
          summary.borrow &&
            SummaryMetric(h, copy, {
              kind: "usd",
              label: t("portfolio.summary.debt"),
              figure: summary.borrow.debt,
              isPartial,
            }),
          summary.borrow &&
            SummaryMetric(h, copy, {
              kind: "usd",
              label: t("portfolio.summary.net_worth"),
              figure: summary.borrow.netWorth,
              isPartial,
            })
        )
      )
    ),
    leftOut !== null &&
      Text(h, { variant: "caption", tone: "muted" }).children(leftOut)
  );
};

/**
 * Manage's summary over its positions, the same figures in every Layout and
 * state, in one compact row: the total value leads, then average APY and
 * claimable rewards, and with borrow positions their debt and the net worth
 * left. A row too narrow for both wraps the metrics under the total.
 */
export const ManageSummary = <M>(h: Html.H<M>, copy: Copy, summary: Summary) =>
  summaryView(h, copy, summary, "positions__summary");

const loadingFigure: SummaryValue = { _tag: "Loading" };

/**
 * The Manage summary's shape while the positions first load: every figure
 * a loader, no borrow figures yet.
 */
export const ManageSummarySkeleton = <M>(h: Html.H<M>, copy: Copy) =>
  summaryView(
    h,
    copy,
    {
      totalValue: loadingFigure,
      averageRate: loadingFigure,
      averageRateType: "apy",
      claimableRewards: loadingFigure,
      borrow: null,
      isPartial: false,
      leftOut: { unpriced: 0, unchecked: 0, uncheckedBorrow: 0, hidden: 0 },
    },
    undefined
  );
