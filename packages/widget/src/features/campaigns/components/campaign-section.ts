import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import { getCampaignProgress } from "../../../domain/earn/campaign.ts";
import { getRateComposition } from "../../../domain/earn/reward-rate.ts";
import { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { held, opaque } from "../../../shared/effect/held-schema.ts";
import { formatPercent } from "../../../shared/lib/number-format.ts";
import {
  DetailList,
  DetailRow,
  Disclosure,
  ExternalLink,
  Meter,
  Notice,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  getCampaignName,
  getCampaignPayoutCaption,
  getCampaignPayouts,
  getCampaignProgressScale,
  getCampaignSectionNotice,
} from "../model/campaign-copy.ts";
import {
  getCampaignAboutModel,
  getCampaignBalanceRules,
} from "../model/campaign-details-copy.ts";
import type { YieldCampaignView } from "../model/yield-campaign-view.ts";
import {
  type CampaignDetailsRequest,
  CampaignDetailsRequestKey,
  CampaignDetailsRequestShare,
} from "./campaign-details-request.ts";
import { CampaignRateRows } from "./campaign-parts.ts";

const CampaignSectionMessage = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  ChangedRequest: { request: CampaignDetailsRequestShare },
  Revealed: {},
});

const Toggle = Html.ref("CampaignSectionToggle", "button");

const revealed = () => CampaignSectionMessage.Revealed();

/**
 * A yield's campaign details: who funds it, its rates, schedule, balance
 * rules and payouts. It opens and comes into view, its toggle focused, when
 * the yield's strip asks for them through the shell's request.
 */
export const CampaignSection = Html.component({
  name: "CampaignSection",
  props: Schema.Struct({
    yieldDto: held(
      "EarnYield",
      (value: unknown): value is EarnYieldWithProvider =>
        typeof value === "object" && value !== null && "rewardRate" in value,
      Schema.toType(EarnYieldWithProvider)
    ),
    view: opaque(
      "YieldCampaignView",
      (value: unknown): value is YieldCampaignView =>
        typeof value === "object" && value !== null && "lifecycle" in value
    ),
    defaultOpen: Schema.Boolean,
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: CampaignSectionMessage,
  reads: {
    instance: WidgetInstanceKey,
    request: {
      provider: CampaignDetailsRequestKey,
      onChange: (request: CampaignDetailsRequest) =>
        CampaignSectionMessage.ChangedRequest({ request }),
    },
  },
}).make({
  init: ($) => ({ open: $.props.defaultOpen }),
  update: {
    ChangedOpen: ($, { open }) => $.evolve({ open }),
    ChangedRequest: ($, { request }) =>
      request?.yieldId === $.props.yieldDto.id
        ? $.evolve({ open: true })
            .run(
              HtmlCommand.scrollIntoView(Toggle, revealed, { block: "nearest" })
            )
            .run(HtmlCommand.focus(Toggle, revealed))
        : $.model,
    Revealed: ($) => $.model,
  },
  view: (h, model) => {
    const { yieldDto, view } = h.props;
    const { t, language } = h.reads.instance.translator;
    const { campaign, lifecycle } = view;
    const progress = getCampaignProgress(campaign, view.now);
    const notice = getCampaignSectionNotice(view, t, language);
    const about = getCampaignAboutModel(view, t);
    const balanceRules = getCampaignBalanceRules(
      view,
      yieldDto.token,
      t,
      language
    );
    return Disclosure(h, {
      key: "campaign-section",
      title: t("campaign.section.title"),
      open: model.open,
      onOpenChange: (open) => CampaignSectionMessage.ChangedOpen({ open }),
      testId: "campaign-section__toggle",
      triggerRef: Toggle,
      content: Stack(h, { gap: 12 })
        .attr("data-testid", "campaign-section")
        .children(
          Stack(h, { gap: 4 }).children(
            Text(h, { weight: "medium" }).children(
              getCampaignName(view, yieldDto)
            ),
            about?.sponsor &&
              Text(h, { variant: "caption", tone: "muted" }).children(
                about.sponsor
              ),
            about?.termsUrl &&
              Stack(h, { direction: "row" }).children(
                ExternalLink(h, {
                  href: about.termsUrl,
                  label: t("campaign.details.terms"),
                  newTabLabel: t("shared.opens_in_new_tab"),
                })
              )
          ),
          CampaignRateRows(h, {
            view,
            composition: getRateComposition(yieldDto.rewardRate, view),
            translator: h.reads.instance.translator,
          }),
          Meter(h, {
            label: t("campaign.details.progress"),
            value: progress * 100,
            valueText: formatPercent(progress, language),
            tone: lifecycle === "ending_soon" ? "warning" : "accent",
            scale: getCampaignProgressScale(view, language),
          }),
          notice && Notice(h, { tone: notice.tone, body: notice.text }),
          DetailList(h).children(
            ...balanceRules.map((rule) =>
              DetailRow(h, {
                label: rule.label,
                value: rule.value,
                caption: rule.caption,
              }).key(rule.id)
            ),
            DetailRow(h, {
              label: t("campaign.details.payouts"),
              value: getCampaignPayouts(view, t),
              caption: getCampaignPayoutCaption(view, t, language),
            }),
            DetailRow(h, {
              label: t("campaign.details.reward_token"),
              value: campaign.rewardToken.symbol,
              logo: {
                name: campaign.rewardToken.symbol,
                src: campaign.rewardToken.logoURI ?? undefined,
              },
            })
          )
        ),
    });
  },
});
