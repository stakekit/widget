import type { Html } from "effect/ui/html";

import {
  getRateComposition,
  type RateComposition,
  type YieldRewardRate,
} from "../../../domain/earn/reward-rate.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatRewardRatePercent } from "../../../shared/lib/number-format.ts";
import {
  Badge,
  Button,
  DetailList,
  DetailRow,
  Notice,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { formatRatePartLabel } from "../../yield-presentation/index.ts";
import {
  type MetaInfoNote,
  RewardRateBreakdown,
} from "../../yield-summary/views.ts";
import {
  getCampaignBadge,
  getCampaignCompositionValue,
  getCampaignFooterNote,
  getCampaignOfferText,
  getCampaignRateSummary,
  getCampaignScheduleLine,
  getCampaignStripNote,
} from "../model/campaign-copy.ts";
import type { YieldCampaignView } from "../model/yield-campaign-view.ts";

/**
 * The selected yield's campaign in one line under its rate: its badge, its
 * end or start date, and a link that brings up its Campaign section; a note
 * follows while it is not earning.
 */
export const CampaignStrip = <M>(
  h: Html.H<M>,
  {
    view,
    onDetails,
    translator: { language, t },
  }: Readonly<{
    view: YieldCampaignView;
    onDetails: M;
    translator: Translator;
  }>
) => {
  const badge = getCampaignBadge(view.lifecycle, t);
  const note = getCampaignStripNote(view, t, language);
  return Stack(h, { gap: 4 })
    .attr("data-testid", "campaign-strip")
    .children(
      Stack(h, {
        direction: "row",
        align: "center",
        justify: "between",
        gap: 8,
      }).children(
        Stack(h, {
          direction: "row",
          align: "center",
          gap: 8,
          wrap: true,
        }).children(
          Badge(h, { label: badge.label, tone: badge.tone }),
          Text(h, {
            variant: "caption",
            tone: view.lifecycle === "ending_soon" ? "warning" : "muted",
          }).children(getCampaignScheduleLine(view, t, language))
        ),
        Button(h, {
          label: t("campaign.details_link"),
          size: "sm",
          variant: "link",
          testId: "campaign-strip__details",
          onPress: onDetails,
        })
      ),
      note && Text(h, { variant: "caption", tone: "muted" }).children(note)
    );
};

/**
 * Offers `yieldDto`'s earning campaign beside a yield without one: what it
 * pays and a switch to it.
 */
export const CampaignOfferBanner = <M>(
  h: Html.H<M>,
  {
    view,
    yieldDto,
    onSwitch,
    translator: { language, t },
  }: Readonly<{
    view: YieldCampaignView;
    yieldDto: EarnYieldWithProvider;
    onSwitch: M;
    translator: Translator;
  }>
) =>
  Notice(h, {
    tone: "accent",
    testId: "campaign-offer",
    body: Text(h).children(
      `${getCampaignOfferText(view, yieldDto, t, language)} `,
      Button(h, {
        label: t("campaign.offer.switch"),
        size: "sm",
        variant: "link",
        onPress: onSwitch,
      })
    ),
  });

/** How the campaign pays, as a note leading the yield's notes. */
export const campaignFooterNote = <M>(
  view: YieldCampaignView,
  { language, t }: Translator
): MetaInfoNote<M> => ({
  text: getCampaignFooterNote(view, t, language),
  icon: "SparkleIcon",
});

/**
 * A rate's composition. With a campaign, its row reads as the campaign
 * stands ("Up to 4.2%", "Paused", or the planned rate before it starts).
 */
export const CampaignRateBreakdown = <M>(
  h: Html.H<M>,
  {
    rewardRate,
    yieldDto,
    view,
    title,
    testId,
    translator,
  }: Readonly<{
    /**
     * The rate to split without a campaign: the yield's, or its selected
     * validators'. A campaign's rate is the yield's, which alone carries its
     * part.
     */
    rewardRate: YieldRewardRate;
    yieldDto: EarnYieldWithProvider;
    view: YieldCampaignView | null;
    title: string;
    testId: string;
    translator: Translator;
  }>
) => {
  if (!view) {
    return RewardRateBreakdown(h, {
      composition: getRateComposition(rewardRate, null),
      title,
      testId,
      translator,
    });
  }
  const { language, t } = translator;
  const composition = getRateComposition(yieldDto.rewardRate, view);
  return RewardRateBreakdown(h, {
    composition,
    // The yield's campaign part under its shown Campaign is a ceiling;
    // without one shown, the breakdown above reads it plain.
    campaignUpTo: true,
    title,
    testId,
    translator,
    campaign: {
      value: getCampaignCompositionValue(view, composition, t, language),
      rateType: view.campaign.rewardRate?.rateType ?? null,
      // Before the start, the total is the yield's own rate today.
      ...(view.lifecycle === "upcoming"
        ? { totalLabel: t("campaign.tip.total_today") }
        : {}),
    },
  });
};

/**
 * A yield's rate as its campaign stands: its own rate, what the campaign
 * adds, and their total (today's, before the campaign starts).
 */
export const CampaignRateRows = <M>(
  h: Html.H<M>,
  {
    view,
    composition,
    translator: { language, t },
  }: Readonly<{
    view: YieldCampaignView;
    composition: RateComposition;
    translator: Translator;
  }>
) =>
  DetailList(h).children(
    DetailRow(h, {
      label: formatRatePartLabel("native", composition.native.rateType, t),
      value: formatRewardRatePercent(composition.native.rate, language),
    }),
    composition.protocolIncentive &&
      DetailRow(h, {
        label: formatRatePartLabel(
          "protocol_incentive",
          composition.protocolIncentive.rateType,
          t
        ),
        value: formatRewardRatePercent(
          composition.protocolIncentive.rate,
          language
        ),
      }),
    DetailRow(h, {
      label: t("campaign.tip.incentive"),
      value: getCampaignRateSummary(view, composition, t, language),
      testId: "campaign-rates__campaign",
    }),
    DetailRow(h, {
      label: t(
        view.lifecycle === "upcoming"
          ? "campaign.tip.total_today"
          : "campaign.tip.total"
      ),
      value: formatRewardRatePercent(composition.total.rate, language),
      testId: "campaign-rates__total",
    })
  );
