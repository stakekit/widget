/**
 * The parts of a position's page that show the position itself, in both
 * Layouts: the placeholder while it loads, the failure with a retry, the
 * summary card and the Details card.
 */
import { DateTime } from "effect";
import type { Html } from "effect/ui/html";
import type { TFunction } from "i18next";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatTokenAmount } from "../../../shared/lib/number-format.ts";
import {
  Button,
  DetailList,
  DetailRow,
  Disclosure,
  ErrorState,
  InfoTip,
  Notice,
  PositionSummary,
  Skeleton,
  Stack,
  Text,
} from "../../../ui/index.ts";
import type { RevealState } from "../../portfolio/views.ts";
import { RewardRateBreakdown } from "../../yield-summary/views.ts";
import {
  getPositionOverviewModel,
  type PositionOverviewModel,
} from "../model/position-overview.ts";
import type { PositionDetailsSources } from "./position-details-source.ts";

/**
 * The position's summary figures and Details facts; null until the position
 * and its balances load.
 */
export const positionOverview = ({
  sources,
  t,
  locale,
  now,
}: Readonly<{
  sources: PositionDetailsSources;
  t: TFunction;
  locale: string;
  now: DateTime.Utc | null;
}>): PositionOverviewModel | null => {
  const { integration, balancesByType, rate } = sources;
  if (!integration || !balancesByType || !rate) return null;
  return getPositionOverviewModel({
    cancellingHandles: sources.cancellingHandles,
    integrationData: integration,
    locale,
    presentationTime:
      now === null ? null : { now, timeZone: DateTime.zoneMakeLocal() },
    positionBalancesByType: balancesByType,
    rate,
    rewardsSummary: sources.rewardsSummary,
    t,
  });
};

/** Stands in for the position's header: its logo, name and provider. */
export const PositionHeaderSkeleton = <M>(h: Html.H<M>) =>
  Stack(h, { direction: "row", align: "center", gap: 12 }).children(
    Skeleton(h, { shape: "circle", size: "lg" }),
    Stack(h, { grow: true, gap: 4 }).children(
      Skeleton(h, { shape: "line", width: "half" }),
      Skeleton(h, { shape: "line", width: "quarter" })
    )
  );

/** Stands in for the position's summary card, in its shape. */
export const PositionSummarySkeleton = <M>(h: Html.H<M>, t: TFunction) =>
  PositionSummary(h, {
    label: t("position_details.your_position"),
    value: "",
    loading: true,
  });

/**
 * Stands in for the position's actions while they load: a tab row, the
 * amount form, its note and its button at the foot.
 */
export const PositionActionsSkeleton = <M>(
  h: Html.H<M>,
  { testId }: Readonly<{ testId?: string | undefined }> = {}
) =>
  Stack(h, { gap: 16, grow: true })
    .attrs({ "aria-busy": "true", "data-testid": testId })
    .children(
      Skeleton(h, { shape: "rect", height: "md" }),
      Skeleton(h, { shape: "rect", height: "panel" }),
      Skeleton(h, { shape: "line", variant: "caption", width: "half" }),
      Stack(h, { grow: true, justify: "end" }).children(
        Skeleton(h, { shape: "rect", height: "cta" })
      )
    );

/**
 * Stands in for a Compact position's page while it loads, in its order:
 * the header, the summary card and the actions.
 */
export const PositionDetailsSkeleton = <M>(h: Html.H<M>, t: TFunction) =>
  Stack(h, { grow: true, gap: 24 })
    .attrs({
      "aria-busy": "true",
      "data-testid": "position-details-skeleton",
    })
    .children(
      PositionHeaderSkeleton(h),
      PositionSummarySkeleton(h, t),
      PositionActionsSkeleton(h)
    );

/**
 * The position failed to load with nothing to show: one error in the place
 * of what it would show, with a retry. An Unchecked Yield says so, as the
 * wallet may hold nothing there.
 */
export const PositionDetailsLoadFailed = <M>(
  h: Html.H<M>,
  {
    t,
    upToDate,
    onRetry,
  }: Readonly<{ t: TFunction; upToDate: boolean; onRetry: M }>
) =>
  ErrorState(h, {
    fill: true,
    testId: "position-details-load-failed",
    title: upToDate
      ? t("position_details.load_failed_title")
      : t("position_details.unchecked_title"),
    body: upToDate
      ? t("shared.load_failed_description")
      : t("position_details.unchecked_body"),
    action: { label: t("shared.retry"), onPress: onRetry },
  });

/**
 * Says the position is as last read, since its yield couldn't be checked
 * again; nothing for one read now.
 */
export const PositionNotUpToDate = <M>(
  h: Html.H<M>,
  {
    t,
    upToDate,
    onRetry,
  }: Readonly<{ t: TFunction; upToDate: boolean; onRetry: M }>
) =>
  upToDate
    ? null
    : Notice(h, {
        tone: "warning",
        testId: "position-not-up-to-date",
        title: t("positions.not_up_to_date"),
        body: t("position_details.not_up_to_date_body"),
        actions: [
          Button(h, { size: "sm", label: t("shared.retry"), onPress: onRetry }),
        ],
      });

/**
 * What the position is worth, leading its page under the header: the USD
 * value, its token amount and its reward rate, then what the wallet earned
 * over the last 7 days and all time when tracked, and the projected yearly
 * earnings. `PositionSummarySkeleton` stands in for it while the page loads.
 */
export const PositionSummaryCard = <M>(
  h: Html.H<M>,
  {
    t,
    overview,
    earnedInfoOpen,
    onEarnedInfo,
  }: Readonly<{
    t: TFunction;
    overview: PositionOverviewModel | null;
    earnedInfoOpen: boolean;
    onEarnedInfo: (open: boolean) => M;
  }>
) => {
  if (overview === null) return null;
  const { summary } = overview;
  return PositionSummary(h, {
    label: t("position_details.your_position"),
    value: summary.value,
    subvalue: summary.subvalue,
    badge: summary.rate,
    ...(summary.rateTone ? { badgeTone: summary.rateTone } : {}),
    rows: summary.rows.map(({ id, info, ...row }) => ({
      ...row,
      ...(info
        ? {
            info: InfoTip(h, {
              key: id,
              label: info.label,
              content: info.text,
              open: earnedInfoOpen,
              onOpenChange: onEarnedInfo,
            }),
          }
        : {}),
    })),
    testId: "position-summary",
  });
};

/**
 * Everything about the position itself the summary card does not show,
 * under one "Details" card, open at first: the balance breakdown (without a
 * lone balance the summary already shows), its Shares and rewards, the
 * controls revealing or hiding its confidential balances, its Share
 * conversions and the reward rate's composition. Nothing when it has none
 * of these. The validators sit in their own section before it; the yield's
 * facts follow it.
 */
export const PositionDetailsDisclosure = <M>(
  h: Html.H<M>,
  {
    translator,
    sources,
    overview,
    open,
    reveal,
    onOpenChange,
    onReveal,
    onHide,
  }: Readonly<{
    translator: Translator;
    sources: PositionDetailsSources;
    overview: PositionOverviewModel | null;
    open: boolean;
    reveal: RevealState;
    onOpenChange: (open: boolean) => M;
    onReveal: M;
    onHide: M;
  }>
) => {
  if (sources.page._tag === "Loading" || overview === null) return null;
  const { t, language: locale } = translator;
  const conversions = [...sources.shareConversions];
  const hasRows =
    overview.breakdownRows.length > 0 || overview.detailRows.length > 0;
  const hidden = sources.revealState === "hidden";
  const revealed = sources.revealState === "revealed";
  const personalized = sources.rate?.personalized ?? false;
  // The rate's composition shows only for earning funds with one to split.
  const composition = overview.hasEarningBalances
    ? (sources.rate?.composition ?? null)
    : null;
  if (
    !hasRows &&
    !hidden &&
    !revealed &&
    conversions.length === 0 &&
    composition === null
  ) {
    return null;
  }

  return Disclosure(h, {
    key: "details",
    title: t("position_details.details"),
    testId: "position-details-disclosure",
    framed: true,
    open,
    onOpenChange,
    content: Stack(h, { gap: 16 }).children(
      hasRows &&
        DetailList(h).children(
          ...overview.breakdownRows.map((row) =>
            DetailRow(h, {
              label: row.label,
              value: row.value,
              tone: row.tone,
              caption: row.subValue,
            })
          ),
          ...overview.detailRows.map((row) =>
            DetailRow(h, { label: row.label, value: row.value })
          )
        ),
      hidden &&
        Stack(h, { gap: 4 }).children(
          Button(h, {
            size: "sm",
            loading: reveal === "revealing",
            label: t("shared.confidential.reveal"),
            onPress: onReveal,
          }),
          reveal === "failed" &&
            Text(h, { tone: "danger" })
              .attr("role", "alert")
              .children(t("shared.confidential.reveal_failed"))
        ),
      revealed &&
        Button(h, {
          size: "sm",
          label: t("shared.confidential.hide"),
          onPress: onHide,
        }),
      conversions.length > 0 &&
        Stack(h, { gap: 4 }).children(
          ...conversions.map(([tokenKey, conversion]) =>
            Text(h, { tone: "muted", numeric: true })
              .key(tokenKey)
              .children(
                `1 ${conversion.symbol} = ${formatTokenAmount(conversion.rate, locale, "nearest")} ${conversion.shareSymbol}`
              )
          )
        ),
      composition !== null &&
        RewardRateBreakdown(h, {
          composition,
          campaignUpTo: !personalized,
          title: t("details.apy_composition.title"),
          testId: personalized
            ? "personalized-reward-rate-breakdown"
            : "reward-rate-breakdown",
          translator,
        })
    ),
  });
};
