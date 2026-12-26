import {
  DateTime,
  Effect,
  Option,
  Schedule,
  Schema,
  Stream,
  Predicate,
} from "effect";
import { memoize } from "effect/Function";
import { AsyncResult } from "effect/reactivity";
import {
  Command,
  Component,
  type Query,
  Subscription,
  UiSchema,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { EarnValidator } from "../../../domain/earn/validator.ts";
import { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getYieldCategory } from "../../../domain/earn/yield.ts";
import { YieldId } from "../../../domain/identity/identifiers.ts";
import {
  HistoryPeriod,
  type HistoryPoint,
} from "../../../domain/portfolio/models.ts";
import {
  loadedCampaignsByYield,
  ProjectCampaigns,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import {
  YieldRewardRateHistory,
  YieldTvlHistory,
} from "../../../queries/yield-insights/yield-insights.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { held } from "../../../shared/effect/held-schema.ts";
import {
  Button,
  Card,
  EmptyState,
  LoadingRegion,
  MetricGroup,
  SegmentedControl,
  Skeleton,
  Stack,
  Text,
  TextStrong,
  TimeSeriesChart,
} from "../../../ui/index.ts";
import {
  getCampaignMetricCaption,
  getCampaignStatusBadge,
  yieldCampaignView,
} from "../../campaigns/index.ts";
import { CampaignSection } from "../../campaigns/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  YieldDetailsHeader,
  YieldFactsSection,
  YieldFactValue,
} from "../../yield-summary/views.ts";
import {
  canPresentRewardRateHistory,
  getEarnDetailsModel,
} from "../model/earn-details.ts";
import {
  toRewardRateHistoryChartPoint,
  toTvlHistoryChartPoint,
} from "../model/history-chart-points.ts";
import {
  getRewardRateHistoryChart,
  getTvlHistoryChart,
  type HistoryChart,
} from "../model/history-chart.ts";
import {
  resolveYieldHistorySeries,
  toHistoryPoints,
  type YieldHistorySeries,
} from "../model/yield-history-series.ts";

const YieldDto = held(
  "EarnYield",
  (value: unknown): value is EarnYieldWithProvider =>
    Predicate.isObjectOrArray(value) && "id" in value && "mechanics" in value,
  Schema.toType(EarnYieldWithProvider)
);
const Validator = held(
  "EarnValidator",
  (value: unknown): value is EarnValidator =>
    Predicate.isObjectOrArray(value) && "address" in value && "key" in value,
  Schema.toType(EarnValidator)
);

const Chart = Schema.Literals(["rate", "tvl"]);
type Chart = typeof Chart.Type;

const EarnDetailsMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  ChangedPeriod: { chart: Chart, period: HistoryPeriod },
  PressedRetry: { chart: Chart, period: HistoryPeriod },
  ChangedFactsOpen: { open: Schema.Boolean },
  ChangedFactTip: { id: Schema.String, open: Schema.Boolean },
});
const Msg = EarnDetailsMessage;

const defaultPeriod: HistoryPeriod = "90d";

/** The history's sampling: daily up to 90 days, weekly beyond. */
const intervalOf = (period: HistoryPeriod): "day" | "week" =>
  period === "1y" || period === "all" ? "week" : "day";

/** Retry only the failed range, including an all-time availability check. */
class RetryHistory extends Command.Service<RetryHistory>()(
  "@stakekit/widget/features/earn/RetryHistory",
  { args: { chart: Chart, yieldId: YieldId, period: HistoryPeriod } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const cache = yield* Effect.context<Query.Cache>();
      return ({ chart, yieldId, period }) => {
        const query =
          chart === "rate" ? YieldRewardRateHistory : YieldTvlHistory;
        return query
          .invalidate({ yieldId, period, interval: intervalOf(period) })
          .pipe(Effect.provide(cache));
      };
    })
  );
}

/** A history read: a page of one Yield's items. */
type HistoryPage = Readonly<{
  yieldId: YieldId;
  period: HistoryPeriod;
  items: ReadonlyArray<unknown>;
}>;

const ratePoints = memoize(
  (items: ReadonlyArray<RateHistoryItem>): ReadonlyArray<HistoryPoint> =>
    toHistoryPoints(items, toRewardRateHistoryChartPoint)
);
const tvlPoints = memoize(
  (items: ReadonlyArray<TvlHistoryItem>): ReadonlyArray<HistoryPoint> =>
    toHistoryPoints(items, toTvlHistoryChartPoint)
);
type RateHistoryItem = Parameters<typeof toRewardRateHistoryChartPoint>[0];
type TvlHistoryItem = Parameters<typeof toTvlHistoryChartPoint>[0];

/** Only the same Yield's previous page may stay while a request is in flight. */
const seriesOf = <Page extends HistoryPage, E>(
  result: AsyncResult.AsyncResult<Page, E>,
  pointsOf: (page: Page) => ReadonlyArray<HistoryPoint>,
  yieldId: YieldId,
  period: HistoryPeriod,
  now: DateTime.Utc | null,
  previouslyDrawn: boolean
): YieldHistorySeries => {
  const page = Option.getOrNull(AsyncResult.value(result));
  const own = page?.yieldId === yieldId ? page : null;
  return resolveYieldHistorySeries({
    hasFailed:
      AsyncResult.isFailure(result) ||
      (page !== null && !own && !result.waiting),
    isWaiting: result.waiting,
    period: own?.period ?? period,
    points: own && pointsOf(own),
    now,
    previouslyDrawn,
  });
};

type HistoryResult<Q> = AsyncResult.AsyncResult<
  Query.Success<Q>,
  Query.Error<Q>
>;

type ChartReads = Readonly<{
  model: Readonly<{
    ratePeriod: HistoryPeriod;
    tvlPeriod: HistoryPeriod;
    now: DateTime.Utc | null;
    rateDrawn: YieldId | null;
    tvlDrawn: YieldId | null;
  }>;
  props: Readonly<{ yieldDto: EarnYieldWithProvider | null }>;
  queries: Readonly<{
    rateHistory?: HistoryResult<typeof YieldRewardRateHistory>;
    tvlHistory?: HistoryResult<typeof YieldTvlHistory>;
    allRates?: HistoryResult<typeof YieldRewardRateHistory>;
    allTvl?: HistoryResult<typeof YieldTvlHistory>;
  }>;
}>;

/** `chart`'s series for the Yield shown; null without one. */
const chartSeries = (
  chart: Chart,
  { model, props, queries }: ChartReads,
  range: "selected" | "all" = "selected"
): YieldHistorySeries | null => {
  const yieldDto = props.yieldDto;
  if (yieldDto === null) return null;
  const all = range === "all";
  return chart === "rate"
    ? seriesOf(
        (all ? queries.allRates : queries.rateHistory) ?? AsyncResult.initial(),
        (page) => ratePoints(page.items),
        yieldDto.id,
        all ? "all" : model.ratePeriod,
        model.now,
        !all && model.rateDrawn === yieldDto.id
      )
    : seriesOf(
        (all ? queries.allTvl : queries.tvlHistory) ?? AsyncResult.initial(),
        (page) => tvlPoints(page.items),
        yieldDto.id,
        all ? "all" : model.tvlPeriod,
        model.now,
        !all && model.tvlDrawn === yieldDto.id
      );
};

/**
 * A first empty period alone cannot tell us there is no history. Check the
 * widest range only then; its cached result also serves the "Show all" action.
 * Never plot it until the user actually selects it.
 */
const displaySeries = (chart: Chart, reads: ChartReads) => {
  const series = chartSeries(chart, reads);
  if (!series) return null;
  if (series.state !== "check") return series;
  const all = chartSeries(chart, reads, "all");
  if (!all || all.state === "hidden") return all;
  if (all.hasFailed) return { ...all, state: "empty" as const, points: [] };
  if (all.state === "drawn") return { ...series, state: "empty" as const };
  return all;
};

const historyArgs = (
  yieldDto: EarnYieldWithProvider | null,
  period: HistoryPeriod
) =>
  yieldDto === null
    ? undefined
    : { yieldId: yieldDto.id, period, interval: intervalOf(period) };

export const EarnDetailsProps = Schema.Struct({
  /** Stable while the selected token or flow's Yield resolves. */
  selectionKey: Schema.optionalKey(Schema.String),
  yieldDto: Schema.NullOr(YieldDto),
  selectedValidators: Schema.Array(Validator),
  loading: Schema.Boolean,
});

/**
 * The details of a Yield beside the Dashboard's Earn form or its flow: the
 * Yield's header, its leading facts as metrics, the provider and validators
 * (`providers`, which the caller draws: the form's can change them, a flow's
 * only names them), its reward-rate and TVL histories with their periods,
 * its campaign and its other facts. A skeleton holds their place while the
 * Yield loads; without one there is nothing to describe.
 */
const EarnDetailsNoDeps = Html.component({
  name: "EarnDetails",
  props: EarnDetailsProps,
  slots: ["providers"],
  model: Schema.Struct({
    now: Schema.NullOr(Schema.DateTimeUtc),
    ratePeriod: HistoryPeriod,
    tvlPeriod: HistoryPeriod,
    /** A period was drawn for this Yield; keep the controls on an empty switch. */
    rateDrawn: Schema.NullOr(YieldId),
    tvlDrawn: Schema.NullOr(YieldId),
    factsOpen: Schema.Boolean,
    factTip: Schema.NullOr(Schema.String),
  }),
  message: EarnDetailsMessage,
  reads: { instance: WidgetInstanceKey },
  queries: {
    rateHistory: {
      query: YieldRewardRateHistory,
      args: ({ props, model }) =>
        props.yieldDto && canPresentRewardRateHistory(props.yieldDto)
          ? historyArgs(props.yieldDto, model.ratePeriod)
          : undefined,
    },
    tvlHistory: {
      query: YieldTvlHistory,
      args: ({ props, model }) =>
        props.yieldDto && getYieldCategory(props.yieldDto) !== "stake"
          ? historyArgs(props.yieldDto, model.tvlPeriod)
          : undefined,
    },
    allRates: {
      query: YieldRewardRateHistory,
      dropPrevious: true,
      args: (reads) =>
        chartSeries("rate", reads)?.state === "check"
          ? historyArgs(reads.props.yieldDto, "all")
          : undefined,
    },
    allTvl: {
      query: YieldTvlHistory,
      dropPrevious: true,
      args: (reads) =>
        chartSeries("tvl", reads)?.state === "check"
          ? historyArgs(reads.props.yieldDto, "all")
          : undefined,
    },
    campaigns: { query: ProjectCampaigns, args: () => ({}) },
  },
}).make({
  init: () => ({
    now: null,
    ratePeriod: defaultPeriod,
    tvlPeriod: defaultPeriod,
    rateDrawn: null,
    tvlDrawn: null,
    // The facts open with the details, as they always did.
    factsOpen: true,
    factTip: null,
  }),
  update: {
    Ticked: ($, { now }) => $.evolve({ now }),
    // Another period is another wait: its chrome has to wait again. The
    // points on screen stay, with the period they belong to.
    ChangedPeriod: ($, { chart, period }) => {
      const series = chartSeries(chart, $);
      const drawn =
        series?.state === "drawn" ? $.props.yieldDto?.id : undefined;
      return chart === "rate"
        ? $.evolve({
            ratePeriod: period,
            rateDrawn: drawn ?? $.model.rateDrawn,
          })
        : $.evolve({
            tvlPeriod: period,
            tvlDrawn: drawn ?? $.model.tvlDrawn,
          });
    },
    PressedRetry: ($, { chart, period }) => {
      const yieldDto = $.props.yieldDto;
      if (!yieldDto) return $.model;
      return $.run(
        RetryHistory.make({ chart, period, yieldId: yieldDto.id }).pipe(
          Command.asNoop
        )
      );
    },
    ChangedFactsOpen: ($, { open }) => $.evolve({ factsOpen: open }),
    // Closing a tip that another replaced leaves the open one.
    ChangedFactTip: ($, { id, open }) => {
      if (open) return $.evolve({ factTip: id });
      return $.model.factTip === id ? $.evolve({ factTip: null }) : $.model;
    },
  },
  subscriptions: () => [
    Subscription.make(
      "presentation-clock",
      Stream.fromEffectSchedule(DateTime.now, Schedule.spaced("1 minute")).pipe(
        Stream.map((now) => Msg.Ticked({ now }))
      )
    ),
  ],
  view: (h, model) => {
    const { configuration, translator } = h.reads.instance;
    const { t, language: locale } = translator;
    const { yieldDto, selectedValidators, loading } = h.props;
    return LoadingRegion(h, {
      key: h.props.selectionKey ?? "yield-details",
      loading,
      placeholder: () => detailsSkeleton(h),
      content: () => {
        if (yieldDto === null) {
          return EmptyState(h, { title: t("earn_details.empty") });
        }
        const validators = new Map(
          selectedValidators.map((validator) => [validator.key, validator])
        );
        const details = getEarnDetailsModel({
          locale,
          selectedValidators: validators,
          t,
          yieldDto,
        });
        const campaign = yieldCampaignView(
          loadedCampaignsByYield(
            h.queries.campaigns ?? AsyncResult.initial(true)
          ),
          yieldDto.id,
          model.now
        );
        const caption = campaign
          ? getCampaignMetricCaption(campaign, yieldDto, t, locale)
          : null;
        const tips = {
          open: model.factTip,
          onOpenChange: (id: string, open: boolean) =>
            Msg.ChangedFactTip({ id, open }),
        };
        const reads = { model, props: h.props, queries: h.queries };
        const rateSeries = displaySeries("rate", reads);
        const tvlSeries = displaySeries("tvl", reads);
        return Stack(h, { gap: 16 }).children(
          YieldDetailsHeader(h, {
            headerBadges: details.headerBadges,
            providerName: details.providerName,
            status: campaign ? getCampaignStatusBadge(campaign, t) : null,
            yieldDto,
            configuration,
            translator,
          }),
          MetricGroup(h, {
            framed: true,
            metrics: details.metricCards.map((card) => ({
              label: card.label,
              value: YieldFactValue(h, { value: card.value, tips, translator }),
              caption:
                card.id === "reward-rate" && caption ? caption : card.subValue,
            })),
          }),
          h.slots.providers,
          canPresentRewardRateHistory(yieldDto) &&
            rateSeries !== null &&
            historySection(h, {
              key: "rate-history",
              chart: getRewardRateHistoryChart({
                locale,
                now: model.now,
                period: rateSeries.period,
                points: rateSeries.points,
                rate: details.figures.rate,
                t,
              }),
              series: rateSeries,
              yieldId: yieldDto.id,
              period: model.ratePeriod,
              onPeriod: (period) =>
                Msg.ChangedPeriod({ chart: "rate", period }),
              onRetry: Msg.PressedRetry({
                chart: "rate",
                period: rateSeries.period,
              }),
              translator,
            }),
          !details.isStakeCategory &&
            tvlSeries !== null &&
            historySection(h, {
              key: "tvl-history",
              chart: getTvlHistoryChart({
                locale,
                now: model.now,
                period: tvlSeries.period,
                points: tvlSeries.points,
                symbol: yieldDto.token.symbol,
                t,
                tvl: details.figures.tvl,
              }),
              series: tvlSeries,
              yieldId: yieldDto.id,
              period: model.tvlPeriod,
              onPeriod: (period) => Msg.ChangedPeriod({ chart: "tvl", period }),
              onRetry: Msg.PressedRetry({
                chart: "tvl",
                period: tvlSeries.period,
              }),
              translator,
            }),
          campaign &&
            CampaignSection(h, {
              key: `campaign-section:${yieldDto.id}`,
              props: { yieldDto, view: campaign, defaultOpen: true },
            }),
          YieldFactsSection(h, {
            now: model.now,
            omit: details.omittedYieldFacts,
            selectedValidators: validators,
            yieldDto,
            open: model.factsOpen,
            onOpenChange: (open) => Msg.ChangedFactsOpen({ open }),
            tips,
            configuration,
            translator,
          })
        );
      },
    });
  },
});

export const EarnDetails = Component.provide(
  EarnDetailsNoDeps,
  RetryHistory.layer
);

/**
 * A Yield's history chart under its title and headline figure, with the
 * period control. While another period loads past a delay, the
 * chart dims over the points it shows.
 */
const historySection = <M>(
  h: Html.H<M>,
  {
    key,
    chart,
    series,
    yieldId,
    period,
    onPeriod,
    onRetry,
    translator: { t },
  }: Readonly<{
    key: string;
    chart: HistoryChart;
    series: YieldHistorySeries;
    yieldId: YieldId;
    period: HistoryPeriod;
    onPeriod: (period: HistoryPeriod) => M;
    onRetry: M;
    translator: Translator;
  }>
) =>
  LoadingRegion(h, {
    key: `${key}:${yieldId}`,
    loading: series.state === "loading",
    placeholder: () => historySkeleton(h),
    content: () =>
      series.state === "hidden"
        ? null
        : Stack(h, { gap: 12 }).children(
            Stack(h, {
              direction: "row",
              align: "center",
              justify: "between",
              gap: 8,
              wrap: true,
            }).children(
              Stack(h, { gap: 2 }).children(
                Text(h).children(
                  chart.title,
                  chart.figure !== null && " ",
                  chart.figure !== null && TextStrong(h).children(chart.figure)
                ),
                chart.secondary !== null &&
                  Text(h, {
                    variant: "caption",
                    tone: "muted",
                    numeric: true,
                  }).children(chart.secondary)
              ),
              SegmentedControl(h, {
                key: `${key}-period`,
                label: t("earn_details.chart_period", { chart: chart.title }),
                options: [
                  { value: "30d", label: t("earn_details.period_1m") },
                  { value: "90d", label: t("earn_details.period_3m") },
                  { value: "1y", label: t("earn_details.period_1y") },
                  { value: "all", label: t("earn_details.period_all") },
                ],
                value: period,
                onChange: onPeriod,
              })
            ),
            series.state !== "empty" &&
              TimeSeriesChart(h, {
                key: `${key}-chart`,
                label: t("earn_details.chart_history", { chart: chart.title }),
                data: chart.data,
                valueAxis: chart.valueAxis,
                timeAxis: chart.timeAxis,
                ...(chart.latestLabel === null
                  ? {}
                  : { latestLabel: chart.latestLabel }),
                ...(chart.caption === null ? {} : { caption: chart.caption }),
                loading:
                  !series.hasFailed &&
                  (series.isRefreshing || series.period !== period),
                refreshKey: series.hasFailed
                  ? "failed"
                  : `${yieldId}:${period}`,
              }),
            (series.state === "empty" || series.hasFailed) &&
              Stack(h, {
                direction: "row",
                align: "center",
                justify: "between",
                gap: 8,
                wrap: true,
              }).children(
                Text(h, { variant: "caption", tone: "muted" })
                  .attr("role", "status")
                  .children(
                    series.hasFailed
                      ? t("earn_details.chart_failed")
                      : t("earn_details.no_chart_data")
                  ),
                series.hasFailed
                  ? Button(h, {
                      variant: "soft",
                      size: "sm",
                      label: t("earn_details.retry_chart", {
                        chart: chart.title,
                      }),
                      loading: series.isRefreshing,
                      onPress: onRetry,
                    })
                  : period !== "all" &&
                      Button(h, {
                        variant: "soft",
                        size: "sm",
                        label: t("earn_details.show_all_history", {
                          chart: chart.title,
                        }),
                        onPress: onPeriod("all"),
                      })
              )
          ),
  });

const historySkeleton = <M>(h: Html.H<M>) =>
  Stack(h, { gap: 12 }).children(
    Stack(h, {
      direction: "row",
      align: "center",
      justify: "between",
      gap: 8,
    }).children(
      Skeleton(h, { shape: "line", width: "quarter" }),
      Skeleton(h, { shape: "rect", height: "sm", width: "half" })
    ),
    TimeSeriesChart(h, { loading: true })
  );

const metricPlaceholders = ["first", "second", "third"] as const;

/**
 * The details while their Yield loads, in the shapes they load into: the
 * header, the metric card and a history chart, so nothing moves when it
 * arrives.
 */
const detailsSkeleton = <M>(h: Html.H<M>) =>
  Stack(h, { gap: 16 })
    .attr("aria-busy", "true")
    .children(
      Stack(h, { direction: "row", align: "center", gap: 12 }).children(
        Skeleton(h, { shape: "circle", size: "lg" }),
        Stack(h, { gap: 4, grow: true }).children(
          Skeleton(h, {
            shape: "line",
            variant: "heading",
            width: "threeQuarters",
          }),
          Skeleton(h, { shape: "line", variant: "caption", width: "half" })
        )
      ),
      Card(h, { padding: 16 }).children(
        Stack(h, { direction: "row", gap: 16 }).children(
          ...metricPlaceholders.map((placeholder) =>
            Stack(h, { gap: 4, grow: true })
              .key(placeholder)
              .children(
                Skeleton(h, {
                  shape: "line",
                  variant: "caption",
                  width: "half",
                }),
                Skeleton(h, {
                  shape: "line",
                  variant: "heading",
                  width: "threeQuarters",
                })
              )
          )
        )
      ),
      historySkeleton(h),
      Stack(h, { gap: 8 }).children(
        Skeleton(h, { shape: "line", width: "quarter" }),
        Skeleton(h, { shape: "line", width: "threeQuarters" }),
        Skeleton(h, { shape: "line", width: "half" })
      )
    );
