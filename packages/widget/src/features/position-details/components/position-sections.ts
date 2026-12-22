/**
 * The parts of a position's page that show its Yield and who it is held
 * through, in both Layouts: the header, the validators section and the
 * Yield's facts.
 */
import type { DateTime } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getExtendedYieldType } from "../../../domain/earn/yield.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  Avatar,
  Badge,
  Card,
  DetailList,
  DetailRow,
  Disclosure,
  ExternalLink,
  Icon,
  Stack,
  Text,
} from "../../../ui/index.ts";
import type { WalletShare } from "../../wallet/index.ts";
import type { WidgetInstanceShare } from "../../widget-instance/index.ts";
import { getValidatorMetaInfo } from "../../yield-entry/index.ts";
import type { YieldSummaryProvider } from "../../yield-summary/index.ts";
import {
  YieldDetailsHeader,
  type YieldFactTips,
  YieldFactsSection,
} from "../../yield-summary/views.ts";
import {
  getPositionHeaderBadges,
  getPositionProviderName,
  type PositionOverviewModel,
} from "../model/position-overview.ts";
import { PositionCampaignRewards } from "./campaign-rewards-card.ts";
import { PositionDetailsDisclosure } from "./overview.ts";
import {
  PositionDetailsMessage,
  type PositionDetailsModel,
} from "./position-details-page.ts";
import type { PositionDetailsSources } from "./position-details-source.ts";

type Configuration = WidgetInstanceShare["configuration"];

/**
 * The head of a position's page in both Layouts: a 40px logo, the name and
 * who provides it on which network. The positions list row carries the
 * position's status; the page does not repeat it.
 */
export const PositionHeader = <M>(
  h: Html.H<M>,
  {
    sources,
    configuration,
    translator,
  }: Readonly<{
    sources: PositionDetailsSources;
    configuration: Configuration;
    translator: Translator;
  }>
) => {
  const { integration } = sources;
  if (integration === null) return null;
  return YieldDetailsHeader(h, {
    density: "compact",
    headerBadges: getPositionHeaderBadges(integration, translator.t),
    providerName: getPositionProviderName({
      integrationData: integration,
      providersDetails: sources.providers ?? [],
    }),
    yieldDto: integration,
    configuration,
    translator,
  });
};

/**
 * Who the position is held through, on a filled card of its own whose
 * header opens its facts, when it has any.
 */
export const PositionSourceDetails = <M>(
  h: Html.H<M>,
  {
    sourceKey,
    name,
    logo,
    stakeType,
    badges = [],
    details,
    open,
    onOpenChange,
    translator: { t },
  }: Readonly<{
    /** Tells the position's sources apart. */
    sourceKey: string;
    name: string;
    logo: string | undefined;
    stakeType: string;
    /** Statuses after the title, such as Preferred or Jailed. */
    badges?: ReadonlyArray<View.Input<M>>;
    /** The facts the header opens; none, and the card does not open. */
    details: View.Input<M> | null;
    open: boolean;
    onOpenChange: (open: boolean) => M;
    translator: Translator;
  }>
) => {
  const title = t("position_details.via", { providerName: name, stakeType });
  const avatar = Avatar(h, {
    key: `source:${sourceKey}`,
    src: logo,
    fallback: name,
    size: "sm",
  });
  // Both cards keep the title at the card's inset, as every section of the
  // page does.
  return details === null
    ? Card(h)
        .key(sourceKey)
        .children(
          Stack(h, { direction: "row", align: "center", gap: 8 }).children(
            avatar,
            Text(h, { weight: "medium" }).children(title),
            ...badges
          )
        )
    : Disclosure(h, {
        key: sourceKey,
        title,
        leading: avatar,
        badges,
        testId: "position-source-details-trigger",
        framed: true,
        open,
        onOpenChange,
        content: details,
      });
};

/** One validator the position is staked with, with its status and facts. */
const ProviderDetails = <M>(
  h: Html.H<M>,
  {
    provider,
    sourceKey,
    stakeType,
    showRate,
    integration,
    open,
    onOpenChange,
    translator,
  }: Readonly<{
    provider: YieldSummaryProvider;
    sourceKey: string;
    stakeType: string;
    /** Whether the validator's own rate is among its facts. */
    showRate: boolean;
    integration: EarnYieldWithProvider;
    open: boolean;
    onOpenChange: (open: boolean) => M;
    translator: Translator;
  }>
) => {
  const { t, language } = translator;
  const metaInfo = getValidatorMetaInfo(
    {
      address: provider.address,
      commission: provider.commission,
      rewardRate: showRate ? provider.rewardRate : undefined,
      rewardType: showRate ? provider.rewardType : undefined,
      stakedBalance: provider.stakedBalance,
      stakedBalanceToken: integration.token,
      votingPower: provider.votingPower,
      website: provider.website,
    },
    t,
    language
  );
  const entries = Object.entries(metaInfo).flatMap(([key, entry]) =>
    entry ? [{ key, entry }] : []
  );
  const inactive =
    provider.status !== undefined && provider.status !== "active";
  return PositionSourceDetails(h, {
    sourceKey,
    name: provider.name ?? provider.address ?? "",
    logo: provider.logo,
    stakeType,
    badges: [
      provider.preferred === true &&
        Icon(h, {
          name: "PreferredIcon",
          size: "sm",
          label: t("details.validators_preferred"),
        }),
      inactive &&
        Badge(h, {
          tone: "warning",
          label: t(
            provider.status === "jailed"
              ? "details.validators_jailed"
              : "details.validators_inactive"
          ),
        }),
    ],
    details:
      entries.length === 0
        ? null
        : DetailList(h).children(
            ...entries.map(({ key, entry }) =>
              DetailRow(h, {
                label: entry.title,
                value:
                  entry.href === undefined
                    ? entry.val
                    : ExternalLink(h, {
                        href: entry.href,
                        label: entry.val,
                        newTabLabel: t("shared.opens_in_new_tab"),
                      }),
                copyable:
                  entry.copyValue === undefined
                    ? undefined
                    : {
                        value: entry.copyValue,
                        label: t("position_details.copy_address", {
                          label: entry.title,
                        }),
                        copiedLabel: t("position_details.copied"),
                      },
              }).key(key)
            )
          ),
    open,
    onOpenChange,
    translator,
  });
};

/**
 * The validators a position is staked with, right after its summary: each on
 * a filled card of its own, with its status and facts, which it opens.
 */
const PositionValidators = <M>(
  h: Html.H<M>,
  {
    sources,
    overview,
    openValidators,
    onValidatorOpenChange,
    translator,
  }: Readonly<{
    sources: PositionDetailsSources;
    overview: PositionOverviewModel | null;
    /** The validators whose facts are open, by key. */
    openValidators: ReadonlyArray<string>;
    onValidatorOpenChange: (key: string, open: boolean) => M;
    translator: Translator;
  }>
) => {
  const { integration, providers, rate } = sources;
  if (
    sources.page._tag === "Loading" ||
    !sources.validatorSource ||
    overview === null ||
    integration === null ||
    !providers?.length
  ) {
    return null;
  }
  const stakeType = translator.t(
    `position_details.stake_type.${getExtendedYieldType(integration)}`
  );
  // Validators show their own rates only when they set what the position
  // earns: not over a Personalized Reward Rate, nor with nothing earning.
  const showRate = overview.hasEarningBalances && !rate?.personalized;
  return Stack(h, { gap: 8 })
    .attr("data-testid", "position-validators")
    .children(
      ...providers.map((provider, index) => {
        const sourceKey = provider.address ?? `${index}`;
        return ProviderDetails(h, {
          provider,
          sourceKey,
          stakeType,
          showRate,
          integration,
          open: openValidators.includes(sourceKey),
          onOpenChange: (open) => onValidatorOpenChange(sourceKey, open),
          translator,
        });
      })
    );
};

/**
 * The Yield's facts after the position's Details, in both Layouts, as the
 * Earn tab shows them: without the facts the page already shows, such as the
 * reward rate its summary leads with.
 */
const PositionYieldFacts = <M>(
  h: Html.H<M>,
  {
    sources,
    overview,
    now,
    open,
    onOpenChange,
    tips,
    configuration,
    translator,
  }: Readonly<{
    sources: PositionDetailsSources;
    overview: PositionOverviewModel | null;
    now: DateTime.Utc | null;
    open: boolean;
    onOpenChange: (open: boolean) => M;
    tips: YieldFactTips<M>;
    configuration: Configuration;
    translator: Translator;
  }>
) => {
  const { integration } = sources;
  if (sources.page._tag === "Loading" || overview === null || !integration) {
    return null;
  }
  return YieldFactsSection(h, {
    now,
    omit: overview.omittedYieldFacts,
    yieldDto: integration,
    open,
    onOpenChange,
    tips,
    configuration,
    translator,
  });
};

/**
 * The position's cards after its summary, 16px apart in both Layouts: its
 * validators, its Details and the Yield's facts. Campaign rewards (18) sit
 * between the validators and the Details.
 */
export const PositionCards = (
  h: Html.H<PositionDetailsMessage>,
  {
    model,
    sources,
    overview,
    configuration,
    translator,
    wallet,
  }: Readonly<{
    model: PositionDetailsModel;
    sources: PositionDetailsSources;
    overview: PositionOverviewModel | null;
    configuration: Configuration;
    translator: Translator;
    /** The wallet, whose rewards the Campaign rewards section reads. */
    wallet: WalletShare;
  }>
) => [
  PositionValidators(h, {
    sources,
    overview,
    openValidators: model.openValidators,
    onValidatorOpenChange: (key, open) =>
      PositionDetailsMessage.ToggledValidator({ key, open }),
    translator,
  }),
  PositionCampaignRewards(h, { sources, wallet }),
  PositionDetailsDisclosure(h, {
    translator,
    sources,
    overview,
    open: model.detailsOpen,
    reveal: model.reveal,
    onOpenChange: (open) => PositionDetailsMessage.ToggledDetails({ open }),
    onReveal: PositionDetailsMessage.PressedReveal(),
    onHide: PositionDetailsMessage.PressedHide(),
  }),
  PositionYieldFacts(h, {
    sources,
    overview,
    now: model.now,
    open: model.factsOpen,
    onOpenChange: (open) => PositionDetailsMessage.ToggledFacts({ open }),
    tips: {
      open: model.factTip,
      onOpenChange: (id, open) =>
        PositionDetailsMessage.ToggledFactTip({ id, open }),
    },
    configuration,
    translator,
  }),
];
