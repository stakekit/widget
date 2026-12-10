import { DateTime, Effect, Option, Schedule, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { EarnValidator } from "#legacy/domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "#legacy/domain/earn/yield-schema.ts";
import { HistoryPeriod } from "#legacy/domain/portfolio/models.ts";

import {
  loadedCampaignsByYield,
  ProjectCampaigns,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import {
  YieldRewardRateHistory,
  YieldTvlHistory,
} from "../../../queries/yield-insights/yield-insights.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  type BusyWait,
  busyHeldLongEnough,
  busyOutlivedDelay,
  DelayedBusy,
  delayedBusyShows,
  delayedBusyTimer,
  delayedBusyTiming,
  settleDelayedBusy,
} from "../../../shared/delayed-busy.ts";
import {
  Card,
  EmptyState,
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
  canRenderYieldHistorySeries,
  resolveYieldHistorySeries,
  toHistoryPoints,
  type YieldHistorySeries,
} from "../model/yield-history-series.ts";

/** A held value, compared by reference. */
const held = <A>(is: (value: object) => boolean) =>
  Schema.declare(
    (value: unknown): value is A =>
      typeof value === "object" && value !== null && is(value)
  );

const YieldDto = held<EarnYieldWithProvider>(
  (value) => "id" in value && "mechanics" in value
);
const Validator = held<EarnValidator>(
  (value) => "address" in value && "key" in value
);

/** A chart's series, kept for the yield it belongs to. */
const HeldSeries = Schema.NullOr(
  held<Readonly<{ yieldId: string; series: YieldHistorySeries }>>(
    (value) => "yieldId" in value && "series" in value
  )
);

const Chart = Schema.Literals(["rate", "tvl"]);
type Chart = typeof Chart.Type;
const charts: ReadonlyArray<Chart> = ["rate", "tvl"];

const EarnDetailsMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  ChangedPeriod: { chart: Chart, period: HistoryPeriod },
  ChangedHistory: { chart: Chart },
  ChangedFactsOpen: { open: Schema.Boolean },
  ChangedFactTip: { id: Schema.String, open: Schema.Boolean },
  BusyOutlived: { chart: Chart, key: Schema.String },
  BusyHeld: { chart: Chart },
});
const Msg = EarnDetailsMessage;

const defaultPeriod: HistoryPeriod = "90d";

/** The history's sampling: daily up to 90 days, weekly beyond. */
const intervalOf = (period: HistoryPeriod): "day" | "week" =>
  period === "1y" || period === "all" ? "week" : "day";

type HeldSeries = typeof HeldSeries.Type;

/** A chart's series, while it belongs to the Yield shown. */
const seriesFor = (held: HeldSeries, yieldId: string | undefined) =>
  held !== null && held.yieldId === yieldId ? held.series : null;

/**
 * What a chart's busy chrome waits on: the load of its period over the
 * points it keeps showing.
 */
const busyWaitOf = (
  held: HeldSeries,
  yieldId: string | undefined,
  period: HistoryPeriod
): BusyWait => {
  const series = seriesFor(held, yieldId);
  return {
    // The points on screen are another period's until the selected one loads.
    busy: series !== null && (series.isRefreshing || series.period !== period),
    key: period,
  };
};

const historyArgs = (
  yieldDto: EarnYieldWithProvider | null,
  period: HistoryPeriod
) =>
  yieldDto === null
    ? undefined
    : { yieldId: yieldDto.id, period, interval: intervalOf(period) };

/**
 * The details of a Yield beside the Dashboard's Earn form or its flow: the
 * Yield's header, its leading facts as metrics, the provider and validators
 * (`providers`, which the caller draws: the form's can change them, a flow's
 * only names them), its reward-rate and TVL histories with their periods,
 * its campaign and its other facts. A skeleton holds their place while the
 * Yield loads; without one there is nothing to describe.
 */
export const EarnDetails = Html.component({
  name: "EarnDetails",
  props: Schema.Struct({
    yieldDto: Schema.NullOr(YieldDto),
    selectedValidators: Schema.Array(Validator),
    loading: Schema.Boolean,
  }),
  slots: ["providers"],
  model: Schema.Struct({
    now: Schema.NullOr(Schema.DateTimeUtc),
    ratePeriod: HistoryPeriod,
    tvlPeriod: HistoryPeriod,
    rateSeries: HeldSeries,
    tvlSeries: HeldSeries,
    /** Each chart's busy chrome, shown only past a delay (`shared/delayed-busy`). */
    rateBusy: DelayedBusy,
    tvlBusy: DelayedBusy,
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
      onChange: () => Msg.ChangedHistory({ chart: "rate" }),
    },
    tvlHistory: {
      query: YieldTvlHistory,
      args: ({ props, model }) => historyArgs(props.yieldDto, model.tvlPeriod),
      onChange: () => Msg.ChangedHistory({ chart: "tvl" }),
    },
    campaigns: { query: ProjectCampaigns, args: () => ({}) },
  },
}).make({
  init: () => ({
    now: null,
    ratePeriod: defaultPeriod,
    tvlPeriod: defaultPeriod,
    rateSeries: null,
    tvlSeries: null,
    rateBusy: null,
    tvlBusy: null,
    // The facts open with the details, as they always did.
    factsOpen: true,
    factTip: null,
  }),
  update: {
    Ticked: ($, { now }) => $.evolve({ now }),
    // Another period is another wait: its chrome has to wait again.
    ChangedPeriod: ($, { chart, period }) => {
      const yieldId = $.props.yieldDto?.id;
      return chart === "rate"
        ? $.evolve({
            ratePeriod: period,
            rateBusy: settleDelayedBusy(
              $.model.rateBusy,
              busyWaitOf($.model.rateSeries, yieldId, period)
            ),
          })
        : $.evolve({
            tvlPeriod: period,
            tvlBusy: settleDelayedBusy(
              $.model.tvlBusy,
              busyWaitOf($.model.tvlSeries, yieldId, period)
            ),
          });
    },
    // Keeps the points on screen, and the period they belong to, while
    // another period loads (`resolveYieldHistorySeries`).
    ChangedHistory: ($, { chart }) => {
      const yieldDto = $.props.yieldDto;
      if (yieldDto === null) return $.model;
      const held = chart === "rate" ? $.model.rateSeries : $.model.tvlSeries;
      const previous = held?.yieldId === yieldDto.id ? held.series : null;
      const series = (() => {
        if (chart === "rate") {
          const result = $.queries.rateHistory;
          return resolveYieldHistorySeries({
            hasFailed: AsyncResult.isFailure(result),
            isWaiting: result.waiting,
            period: $.model.ratePeriod,
            points: Option.getOrNull(
              Option.map(AsyncResult.value(result), (page) =>
                toHistoryPoints(page.items, toRewardRateHistoryChartPoint)
              )
            ),
            previous,
          });
        }
        const result = $.queries.tvlHistory;
        return resolveYieldHistorySeries({
          hasFailed: AsyncResult.isFailure(result),
          isWaiting: result.waiting,
          period: $.model.tvlPeriod,
          points: Option.getOrNull(
            Option.map(AsyncResult.value(result), (page) =>
              toHistoryPoints(page.items, toTvlHistoryChartPoint)
            )
          ),
          previous,
        });
      })();
      const next = { yieldId: yieldDto.id, series };
      return chart === "rate"
        ? $.evolve({
            rateSeries: next,
            rateBusy: settleDelayedBusy(
              $.model.rateBusy,
              busyWaitOf(next, yieldDto.id, $.model.ratePeriod)
            ),
          })
        : $.evolve({
            tvlSeries: next,
            tvlBusy: settleDelayedBusy(
              $.model.tvlBusy,
              busyWaitOf(next, yieldDto.id, $.model.tvlPeriod)
            ),
          });
    },
    BusyOutlived: ($, { chart, key }) => {
      const yieldId = $.props.yieldDto?.id;
      return chart === "rate"
        ? $.evolve({
            rateBusy: busyOutlivedDelay(
              $.model.rateBusy,
              busyWaitOf($.model.rateSeries, yieldId, $.model.ratePeriod),
              key
            ),
          })
        : $.evolve({
            tvlBusy: busyOutlivedDelay(
              $.model.tvlBusy,
              busyWaitOf($.model.tvlSeries, yieldId, $.model.tvlPeriod),
              key
            ),
          });
    },
    BusyHeld: ($, { chart }) => {
      const yieldId = $.props.yieldDto?.id;
      return chart === "rate"
        ? $.evolve({
            rateBusy: busyHeldLongEnough(
              $.model.rateBusy,
              busyWaitOf($.model.rateSeries, yieldId, $.model.ratePeriod)
            ),
          })
        : $.evolve({
            tvlBusy: busyHeldLongEnough(
              $.model.tvlBusy,
              busyWaitOf($.model.tvlSeries, yieldId, $.model.tvlPeriod)
            ),
          });
    },
    ChangedFactsOpen: ($, { open }) => $.evolve({ factsOpen: open }),
    // Closing a tip that another replaced leaves the open one.
    ChangedFactTip: ($, { id, open }) => {
      if (open) return $.evolve({ factTip: id });
      return $.model.factTip === id ? $.evolve({ factTip: null }) : $.model;
    },
  },
  subscriptions: ({ model, props }) => [
    Subscription.make(
      "presentation-clock",
      Stream.fromEffectSchedule(DateTime.now, Schedule.spaced("1 minute")).pipe(
        Stream.map((now) => Msg.Ticked({ now }))
      )
    ),
    ...charts.map((chart) => {
      const { busy, held, period } =
        chart === "rate"
          ? {
              busy: model.rateBusy,
              held: model.rateSeries,
              period: model.ratePeriod,
            }
          : {
              busy: model.tvlBusy,
              held: model.tvlSeries,
              period: model.tvlPeriod,
            };
      const wait = busyWaitOf(held, props.yieldDto?.id, period);
      const timer = delayedBusyTimer(busy, wait);
      // Keyed by the wait: a new period restarts its timer.
      return (
        timer !== null &&
        Subscription.make(`busy-${timer}-${chart}`, wait.key, (key) =>
          Stream.fromEffect(
            Effect.sleep(
              timer === "show-after"
                ? delayedBusyTiming.showAfter
                : delayedBusyTiming.minVisible
            )
          ).pipe(
            Stream.map(() =>
              timer === "show-after"
                ? Msg.BusyOutlived({ chart, key })
                : Msg.BusyHeld({ chart })
            )
          )
        )
      );
    }),
  ],
  view: (h, model) => {
    const { configuration, translator } = h.reads.instance;
    const { t, language: locale } = translator;
    const { yieldDto, selectedValidators, loading } = h.props;
    if (loading) return detailsSkeleton(h);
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
      loadedCampaignsByYield(h.queries.campaigns ?? AsyncResult.initial(true)),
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
    const rateSeries = seriesFor(model.rateSeries, yieldDto.id);
    const tvlSeries = seriesFor(model.tvlSeries, yieldDto.id);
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
        canRenderYieldHistorySeries(rateSeries) &&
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
          busy: delayedBusyShows(
            model.rateBusy,
            busyWaitOf(model.rateSeries, yieldDto.id, model.ratePeriod)
          ),
          period: model.ratePeriod,
          onPeriod: (period) => Msg.ChangedPeriod({ chart: "rate", period }),
          translator,
        }),
      !details.isStakeCategory &&
        tvlSeries !== null &&
        canRenderYieldHistorySeries(tvlSeries) &&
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
          busy: delayedBusyShows(
            model.tvlBusy,
            busyWaitOf(model.tvlSeries, yieldDto.id, model.tvlPeriod)
          ),
          period: model.tvlPeriod,
          onPeriod: (period) => Msg.ChangedPeriod({ chart: "tvl", period }),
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

/**
 * A Yield's history chart under its title and headline figure, with the
 * period control. While another period loads past a delay (`busy`), the
 * chart dims over the points it shows.
 */
const historySection = <M>(
  h: Html.H<M>,
  {
    key,
    chart,
    series,
    busy,
    period,
    onPeriod,
    translator: { t },
  }: Readonly<{
    key: string;
    chart: HistoryChart;
    series: YieldHistorySeries;
    /** The busy chrome shows over the points kept on screen. */
    busy: boolean;
    period: HistoryPeriod;
    onPeriod: (period: HistoryPeriod) => M;
    translator: Translator;
  }>
) =>
  Stack(h, { gap: 12 })
    .key(key)
    .children(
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
        loading: series.isLoading || busy,
        emptyLabel: t("earn_details.no_chart_data"),
      })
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
      Stack(h, { gap: 12 }).children(
        Stack(h, {
          direction: "row",
          align: "center",
          justify: "between",
          gap: 8,
        }).children(
          Skeleton(h, { shape: "line", width: "quarter" }),
          Skeleton(h, { shape: "rect", height: "sm", width: "quarter" })
        ),
        Skeleton(h, { shape: "rect", height: "section" })
      ),
      Stack(h, { gap: 8 }).children(
        Skeleton(h, { shape: "line", width: "quarter" }),
        Skeleton(h, { shape: "line", width: "threeQuarters" }),
        Skeleton(h, { shape: "line", width: "half" })
      )
    );
