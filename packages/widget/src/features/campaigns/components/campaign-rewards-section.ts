import {
  DateTime,
  Effect,
  Option,
  Schedule,
  Schema,
  Stream,
  Predicate,
} from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Query, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { Decimal } from "../../../domain/finance/scalars.ts";
import { CampaignId } from "../../../domain/identity/identifiers.ts";
import {
  CampaignPayouts,
  campaignPayouts,
  WalletCampaignRewards,
} from "../../../queries/campaign-rewards/campaign-rewards.ts";
import {
  type ApiReadError,
  WalletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import {
  loadedCampaignsByYield,
  ProjectCampaigns,
} from "../../../queries/project-campaigns/project-campaigns.ts";
import { held } from "../../../shared/effect/held-schema.ts";
import {
  Box,
  Button,
  DetailList,
  DetailRow,
  Disclosure,
  LoadingRegion,
  MetricGroup,
  Notice,
  Skeleton,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  getCampaignPayoutRow,
  getCampaignRewardsSectionModel,
} from "../model/campaign-rewards-copy.ts";
import type { ReadyCampaignRewardsView } from "../model/campaign-rewards-view.ts";
import { yieldCampaignRewards } from "../model/yield-campaign-rewards.ts";
import { yieldCampaignView } from "../model/yield-campaign.ts";

const RECENT_PAYOUTS = 5;

/** Loads the wallet's campaign rewards, or a campaign's payouts, again. */
class RetryCampaignRewards extends Command.Service<RetryCampaignRewards>()(
  "@stakekit/widget/features/campaigns/RetryCampaignRewards",
  {
    args: {
      owner: WalletScopeOwnerArgs,
      campaignId: Schema.NullOr(CampaignId),
    },
  }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      // The Widget Instance's query cache, where the entries refresh.
      const cache = yield* Effect.context<Query.Cache>();
      return ({ owner, campaignId }) =>
        (campaignId === null
          ? WalletCampaignRewards.invalidate(owner)
          : CampaignPayouts.invalidate({ owner, campaignId })
        ).pipe(Effect.provide(cache));
    })
  );
}

const CampaignRewardsMessage = UiSchema.TaggedEnum({
  Ticked: { now: Schema.DateTimeUtc },
  ChangedOpen: { open: Schema.Boolean },
  PressedRetry: {},
  PressedRetryPayouts: {},
  ToggledPayouts: {},
  PressedMorePayouts: {},
});
const Msg = CampaignRewardsMessage;

/**
 * A position's rewards in its yield's Campaign: what the wallet earned over
 * the whole campaign, why it does or doesn't earn, and its payouts. Nothing
 * when the wallet has no rewards there; while they load or fail, it shows
 * only for a yield that runs a campaign. The position stays usable whatever
 * the rewards' state.
 */
const CampaignRewardsSectionNoDeps = Html.component({
  name: "CampaignRewardsSection",
  props: Schema.Struct({
    yieldDto: held(
      "EarnYield",
      (value: unknown): value is EarnYieldWithProvider =>
        Predicate.isObjectOrArray(value) && "rewardRate" in value,
      Schema.toType(EarnYieldWithProvider)
    ),
    owner: WalletScopeOwnerArgs,
    /** What the wallet holds in the yield now, as its campaign would count it. */
    liveBalance: Decimal,
  }),
  model: Schema.Struct({
    now: Schema.NullOr(Schema.DateTimeUtc),
    open: Schema.Boolean,
    /** Every loaded payout shows, not only the recent ones. */
    payoutsExpanded: Schema.Boolean,
  }),
  message: CampaignRewardsMessage,
  reads: { instance: WidgetInstanceKey },
  queries: {
    rewards: {
      query: WalletCampaignRewards,
      dropPrevious: true,
      args: ({ props }) => props.owner,
    },
    campaigns: { query: ProjectCampaigns, args: () => ({}) },
    payouts: {
      query: CampaignPayouts,
      dropPrevious: true,
      args: ({ props, queries, model }) => {
        const rewarded = rewardedOf(props.yieldDto, queries, model.now);
        return rewarded
          ? { owner: props.owner, campaignId: rewarded.rewards.campaignId }
          : undefined;
      },
    },
  },
}).make({
  init: () => ({ now: null, open: true, payoutsExpanded: false }),
  update: {
    Ticked: ($, { now }) => $.evolve({ now }),
    ChangedOpen: ($, { open }) => $.evolve({ open }),
    PressedRetry: ($) =>
      $.run(
        RetryCampaignRewards.make({
          owner: $.props.owner,
          campaignId: null,
        }).pipe(Command.asNoop)
      ),
    PressedRetryPayouts: ($) => {
      const rewarded = rewardedOf($.props.yieldDto, $.queries, $.model.now);
      return rewarded
        ? $.run(
            RetryCampaignRewards.make({
              owner: $.props.owner,
              campaignId: rewarded.rewards.campaignId,
            }).pipe(Command.asNoop)
          )
        : $.model;
    },
    ToggledPayouts: ($) =>
      $.evolve({ payoutsExpanded: !$.model.payoutsExpanded }),
    PressedMorePayouts: ($) => $.loadMore("payouts"),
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
    const { yieldDto } = h.props;
    const { translator } = h.reads.instance;
    const { t, language: locale } = translator;
    const { rewards } = h.queries;
    const page = AsyncResult.value(rewards).pipe(Option.getOrNull);
    const rewarded = rewardedOf(yieldDto, h.queries, model.now);
    const retryNotice = (
      text: string,
      retryLabel: string,
      onRetry: typeof Msg.Type,
      testId?: string
    ) =>
      Notice(h, {
        tone: "neutral",
        testId,
        body: text,
        actions: [
          Button(h, {
            label: retryLabel,
            size: "sm",
            variant: "link",
            onPress: onRetry,
          }),
        ],
      });
    // The wallet may have no rewards here: only a yield that runs a
    // campaign holds their place.
    if (
      page === null &&
      !yieldCampaignView(
        loadedCampaignsByYield(h.queries.campaigns),
        yieldDto.id,
        model.now
      )
    )
      return Box(h).attr("hidden", "");
    const loading = page === null && !AsyncResult.isFailure(rewards);
    const placeholder = () =>
      Stack(h, { gap: 12 })
        .attr("data-testid", "campaign-rewards__loading")
        .children(
          Skeleton(h, { shape: "rect", height: "lg" }),
          Skeleton(h, { shape: "line", width: "half" }),
          Skeleton(h, { shape: "rect", height: "md" })
        );
    const body = (() => {
      if (page === null) {
        return AsyncResult.isFailure(rewards)
          ? retryNotice(
              t("campaign.rewards.notice.unavailable"),
              t("campaign.rewards.notice.retry"),
              Msg.PressedRetry(),
              "campaign-rewards__unavailable"
            )
          : null;
      }
      if (!rewarded) return null;
      const view: ReadyCampaignRewardsView = {
        _tag: "Ready",
        ...rewarded,
        liveBalance: h.props.liveBalance,
        // The latest reload failed; the rewards are the last that loaded.
        stale: AsyncResult.isFailure(rewards),
        timeZone: DateTime.zoneMakeLocal(),
      };
      const section = getCampaignRewardsSectionModel(
        view,
        yieldDto.token,
        t,
        locale
      );
      return Stack(h, { gap: 12 }).children(
        ...section.notices.map((notice) =>
          Notice(h, {
            tone: notice.tone,
            title: notice.title ?? undefined,
            body: notice.text,
            testId: `campaign-rewards__notice-${notice.id}`,
          }).key(notice.id)
        ),
        section.metrics.length > 0 &&
          MetricGroup(h, {
            columns: 3,
            metrics: section.metrics.map((metric) => ({
              label: metric.label,
              value: metric.value,
              caption: metric.caption,
              testId: `campaign-rewards__${metric.id}`,
            })),
          }),
        view.stale &&
          retryNotice(
            t("campaign.rewards.notice.unavailable"),
            t("campaign.rewards.notice.retry"),
            Msg.PressedRetry()
          ),
        section.compoundNote &&
          Text(h, { variant: "caption", tone: "muted" }).children(
            section.compoundNote
          ),
        payoutsView(view)
      );
    })();

    /**
     * The wallet's payouts in the campaign: the five most recent, then every
     * loaded one once expanded, page after page. Nothing before the first.
     */
    function payoutsView(view: ReadyCampaignRewardsView) {
      const result = h.queries.payouts;
      const data = AsyncResult.value(result).pipe(Option.getOrNull);
      const payouts = campaignPayouts(data?.pages ?? []);
      const failed = AsyncResult.isFailure(result);
      const failedNotice = retryNotice(
        t("campaign.rewards.payouts.unavailable"),
        t("campaign.rewards.payouts.retry"),
        Msg.PressedRetryPayouts()
      );
      if (payouts.items.length === 0) {
        if (failed) return failedNotice;
        return data === null
          ? Skeleton(h, { shape: "rect", height: "md" })
          : null;
      }
      const expanded = model.payoutsExpanded;
      const total = payouts.total ?? payouts.items.length;
      const more = data?.more._tag;
      return Stack(h, { gap: 8 })
        .attr("data-testid", "campaign-rewards__payouts")
        .children(
          Stack(h, {
            direction: "row",
            align: "center",
            justify: "between",
            gap: 8,
          }).children(
            Text(h, { weight: "medium" }).children(
              expanded
                ? t("campaign.rewards.payouts.all", { count: total })
                : t("campaign.rewards.payouts.recent")
            ),
            total > RECENT_PAYOUTS &&
              Button(h, {
                label: expanded
                  ? t("campaign.rewards.payouts.show_less")
                  : t("campaign.rewards.payouts.show_all", { count: total }),
                size: "sm",
                variant: "link",
                onPress: Msg.ToggledPayouts(),
              })
          ),
          DetailList(h).children(
            ...(expanded
              ? payouts.items
              : payouts.items.slice(0, RECENT_PAYOUTS)
            ).map((payout, index) => {
              const row = getCampaignPayoutRow(
                payout,
                view,
                yieldDto.token,
                t,
                locale
              );
              return DetailRow(h, {
                label: row.label,
                value: row.value,
                tone: payout.status === "paid" ? "success" : "default",
                caption: row.caption,
              }).key(`${payout.txHash ?? "pending"}-${index}`);
            })
          ),
          expanded && more === "Failed" && failedNotice,
          expanded &&
            (more === "Available" || more === "Loading") &&
            Stack(h, { direction: "row" }).children(
              Button(h, {
                label: t("campaign.rewards.payouts.show_more"),
                size: "sm",
                variant: "secondary",
                loading: more === "Loading",
                onPress: Msg.PressedMorePayouts(),
              })
            )
        );
    }

    // Nothing to show takes no place among the page's sections.
    if (!body && !loading) return Box(h).attr("hidden", "");
    return Disclosure(h, {
      key: "campaign-rewards",
      title: t("campaign.rewards.title"),
      framed: true,
      open: model.open,
      onOpenChange: (open) => Msg.ChangedOpen({ open }),
      content: Stack(h, { gap: 12 })
        .attr("data-testid", "campaign-rewards")
        .children(
          LoadingRegion(h, {
            key: `${h.props.owner.network}:${h.props.owner.address}:${yieldDto.id}`,
            loading,
            placeholder,
            content: () => body,
          })
        ),
    });
  },
});

/** The wallet's rewards in the yield's Campaign, once they loaded. */
const rewardedOf = (
  yieldDto: EarnYieldWithProvider,
  queries: Readonly<{
    rewards: AsyncResult.AsyncResult<
      typeof WalletCampaignRewards.success.Type,
      ApiReadError
    >;
    campaigns: Parameters<typeof loadedCampaignsByYield>[0];
  }>,
  now: DateTime.Utc | null
) =>
  yieldCampaignRewards({
    campaignsByYield: loadedCampaignsByYield(queries.campaigns),
    items:
      AsyncResult.value(queries.rewards).pipe(Option.getOrNull)?.items ?? null,
    now,
    yieldId: yieldDto.id,
  });

/** A position's Campaign rewards, with its retry. */
export const CampaignRewardsSection = Component.provide(
  CampaignRewardsSectionNoDeps,
  RetryCampaignRewards.layer
);
