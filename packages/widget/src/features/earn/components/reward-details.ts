import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { getEffectiveYieldRewardRateDetails } from "../../../domain/earn/reward-rate.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getYieldOutputAmount,
  getYieldOutputToken,
  hasYieldBearingOutputToken,
} from "../../../domain/earn/yield.ts";
import { equalTokens } from "../../../domain/token/token.ts";
import {
  Avatar,
  Divider,
  MorphoMark,
  RichText,
  Stack,
  Text,
  TextStrong,
} from "../../../ui/index.ts";
import type { yieldCampaignView } from "../../campaigns/index.ts";
import { CampaignRateBreakdown, CampaignStrip } from "../../campaigns/views.ts";
import { type WidgetInstanceShare } from "../../widget-instance/index.ts";
import { getYieldTypeLabels } from "../../yield-presentation/index.ts";
import {
  EstimatedRewardAmounts,
  isMorphoProvider,
  RewardTokenSymbols,
  YieldImpact,
} from "../../yield-summary/views.ts";
import type { earnEntry } from "../model/earn-page.ts";
import {
  formatEntryFigure,
  formatEstimatedRewards,
} from "../model/entry-figure.ts";
import { EarnPageMessage as Msg } from "./earn-message.ts";
import type { EarnQueryResults } from "./earn-reads.ts";

/** The selected strategy, its estimated output and the wallet's yield impact. */
export const rewardDetails = (
  h: Html.H<typeof Msg.Type>,
  {
    selected,
    entry,
    split,
    earnPresentation,
    translator,
    campaign,
    positions,
  }: Readonly<{
    selected: EarnYieldWithProvider;
    entry: ReturnType<typeof earnEntry>["form"];
    split: boolean;
    earnPresentation: WidgetInstanceShare["configuration"]["hostProfile"]["earnPresentation"];
    translator: WidgetInstanceShare["translator"];
    campaign: ReturnType<typeof yieldCampaignView>;
    positions: EarnQueryResults["positions"] | undefined;
  }>
) => {
  const { t, language: locale } = translator;
  const showStrategy = !earnPresentation.zerion;
  const outputToken = getYieldOutputToken(selected);
  const validators = [...entry.selectedValidators.values()];
  const providers = entry.providers ?? [];
  const first = validators[0];
  const strategyProvider = first
    ? {
        key: first.key,
        logo: providers[0]?.logo ?? first.logoURI,
        name: providers[0]?.name ?? first.name ?? first.address,
        shape: "square" as const,
      }
    : {
        key: selected.provider?.id ?? selected.providerId ?? selected.id,
        logo: providers[0]?.logo ?? selected.provider?.logoURI ?? undefined,
        name:
          providers[0]?.name ??
          selected.provider?.name ??
          selected.providerId ??
          selected.metadata.name,
        shape: "round" as const,
      };
  const providerName =
    validators.length > 1
      ? t("details.selected_validators_summary_other", {
          providerName: strategyProvider.name,
        })
      : strategyProvider.name;
  const hasAmount =
    entry.amountEntered &&
    !entry.validation.hasErrors &&
    entry.amount.isGreaterThan(0);
  // A receipt token is not the principal. Without a conversion rate or
  // with a different input, name the token but never assume a 1:1 trade.
  const output =
    outputToken &&
    hasAmount &&
    entry.token &&
    equalTokens(entry.token, selected.token) &&
    hasYieldBearingOutputToken(selected) &&
    !selected.mechanics.fee?.deposit?.isGreaterThan(0)
      ? getYieldOutputAmount(selected, entry.amount)
      : null;
  const outputFigure = output
    ? `≈ ${formatEntryFigure({
        amount: output.amount,
        amountEntered: hasAmount,
        locale,
        unit: output.token.symbol,
      })}`
    : outputToken?.symbol;
  const rewardRate = getEffectiveYieldRewardRateDetails({
    selectedValidators: entry.selectedValidators,
    yieldDto: selected,
  });
  const { rewardToken } = entry;
  const holdings =
    entry.connected && positions && AsyncResult.isSuccess(positions)
      ? positions.value.items
      : null;
  const position = holdings?.find((item) => item.yieldId === selected.id);
  return Stack(h, { gap: 16 }).children(
    // Split, the strategy shows even without an output token, and a rule
    // parts it from the rewards.
    showStrategy &&
      (outputToken || split) &&
      Stack(h, {
        direction: "row",
        align: "center",
        justify: "between",
        gap: 8,
        wrap: true,
      }).children(
        outputToken
          ? Text(h, { tone: "muted" }).children(
              `${t("details.rewards.receive_output")} `,
              TextStrong(h).children(outputFigure)
            )
          : Text(h, { tone: "muted" }).children(t("details.yield_strategy")),
        Stack(h, { direction: "row", align: "center", gap: 4 }).children(
          !outputToken &&
            Text(h, { tone: "muted" }).children(
              getYieldTypeLabels(selected, t).title
            ),
          Avatar(h, {
            key: `strategy:${strategyProvider.key}`,
            src: strategyProvider.logo,
            fallback: strategyProvider.name,
            size: "xs",
            shape: strategyProvider.shape,
          }),
          Text(h, { tone: "muted" }).children(
            t("details.via", { providerName })
          )
        )
      ),
    campaign &&
      CampaignStrip(h, {
        view: campaign,
        onDetails: Msg.PressedCampaignDetails(),
        translator,
      }),
    split && showStrategy && Divider(h),
    earnPresentation.zerion &&
      rewardToken &&
      Stack(h, {
        direction: "row",
        align: "center",
        justify: "between",
        gap: 8,
      }).children(
        Text(h, { tone: "muted" }).children(
          RichText(h, {
            text: t("details.rewards.receive"),
            parts: {
              symbols1: () =>
                TextStrong(h).children(
                  ...RewardTokenSymbols(h, rewardToken.rewardTokens)
                ),
            },
          })
        ),
        Stack(h, { direction: "row", align: "center", gap: 4 }).children(
          rewardToken.logoUri &&
            Avatar(h, {
              key: "reward-provider",
              src: rewardToken.logoUri,
              fallback: rewardToken.providerName,
              size: "xs",
            }),
          isMorphoProvider(rewardToken.providerName) && MorphoMark(h),
          Text(h, { tone: "muted" }).children(rewardToken.providerName)
        )
      ),
    holdings &&
      entry.token &&
      YieldImpact(h, {
        action: {
          kind: "earn",
          balanceRate: position?.rewardRate ?? null,
          campaign: campaign !== null,
          addedYearly: entry.estimatedRewards?.yearly ?? null,
        },
        amount: hasAmount && !positions?.waiting ? entry.amount : null,
        balances: position?.balances ?? [],
        token: entry.token,
        translator,
        yieldDto: selected,
      }),
    EstimatedRewardAmounts(h, {
      figures: formatEstimatedRewards({
        amountEntered: hasAmount,
        amountUsd: entry.priceUsd,
        estimatedRewards: entry.estimatedRewards,
        locale,
        unit: entry.rewardsTokenSymbol,
      }),
      rewardsWording: earnPresentation.zerion,
      translator,
    }),
    rewardRate &&
      CampaignRateBreakdown(h, {
        rewardRate,
        yieldDto: selected,
        view: campaign,
        title: t("details.apy_composition.title"),
        testId: "reward-rate-breakdown",
        translator,
      })
  );
};
