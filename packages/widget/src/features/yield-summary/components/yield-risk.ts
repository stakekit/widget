import type { Html } from "effect/ui/html";

import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getYieldRiskDisplay,
  type YieldRiskDisplay,
} from "../../../domain/earn/yield.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  Badge,
  Card,
  ExternalLink,
  InfoTip,
  Stack,
  Text,
  type Tone,
  VisuallyHidden,
} from "../../../ui/index.ts";
import {
  getRiskRatingTone,
  getYieldRiskSourceLabel,
} from "../../yield-presentation/index.ts";

/**
 * What a rater's scale measures and runs over, and where it explains it. An
 * unknown rater reads as a letter scale, without a link.
 */
const riskScale = (
  risk: YieldRiskDisplay,
  { t }: Translator
): Readonly<{ scale: string; methodology?: string }> => {
  switch (risk.source) {
    case "credora":
      return {
        scale: t("details.risk.scale.credora"),
        methodology:
          "https://www.credora.network/docs/methodologies/defi-rating-scale/",
      };
    case "stakingRewards":
      return {
        scale: t("details.risk.scale.staking_rewards"),
        methodology:
          "https://docs.stakingrewards.com/verified-provider-program/verification-methodology/sr-rating/provider-ratings",
      };
    default:
      return {
        scale: t("details.risk.scale.other", {
          source: getYieldRiskSourceLabel(risk.source, t),
        }),
      };
  }
};

/**
 * What the rating's band means, by the tone it reads in; a rating outside the
 * letter bands says none.
 */
const gradeMeanings = {
  info: "details.risk.grade.positive",
  warning: "details.risk.grade.warning",
  danger: "details.risk.grade.danger",
  neutral: undefined,
  accent: undefined,
  success: undefined,
} as const satisfies Record<Tone, string | undefined>;

/** Whether the rating's info tip shows, and what asks to change it. */
type RiskTip<M> = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => M;
}>;

/**
 * The rating's badge beside the info tip that explains it: what its rater's
 * scale measures, what this grade means on it, and a link to the rater's
 * methodology.
 */
export const YieldRiskRatingActions = <M>(
  h: Html.H<M>,
  {
    risk,
    testId,
    tip,
    translator,
  }: Readonly<{
    risk: YieldRiskDisplay;
    testId?: string;
    tip: RiskTip<M>;
    translator: Translator;
  }>
) => {
  const { t } = translator;
  const { scale, methodology } = riskScale(risk, translator);
  const meaning = gradeMeanings[getRiskRatingTone(risk)];
  return Stack(h, { direction: "row", align: "center", gap: 8 }).children(
    Stack(h, { as: "span", direction: "row", align: "center" })
      .attr("data-testid", testId)
      .children(
        VisuallyHidden(h).children(`${t("details.risk.title")}: `),
        Badge(h, { label: risk.rating, tone: getRiskRatingTone(risk) })
      ),
    InfoTip(h, {
      key: "risk",
      label: t("details.risk.info_aria_label"),
      open: tip.open,
      onOpenChange: tip.onOpenChange,
      content: Stack(h, { gap: 8 }).children(
        Text(h, { as: "p" }).children(scale),
        meaning !== undefined &&
          Text(h, { as: "p", weight: "medium" }).children(
            t(meaning, { rating: risk.rating })
          ),
        Text(h, { as: "p", variant: "caption", tone: "muted" }).children(
          t("details.risk.not_a_guarantee")
        ),
        methodology !== undefined &&
          Text(h, { as: "p", variant: "caption" }).children(
            ExternalLink(h, {
              href: methodology,
              label: t("details.risk.methodology", {
                source: getYieldRiskSourceLabel(risk.source, t),
              }),
              newTabLabel: t("shared.opens_in_new_tab"),
            })
          )
      ),
    })
  );
};

/** A yield's risk rating, who rated it, and what the rating means. */
export const YieldRiskRatingSummary = <M>(
  h: Html.H<M>,
  {
    yieldDto,
    tip,
    translator,
  }: Readonly<{
    yieldDto: EarnYieldWithProvider;
    tip: RiskTip<M>;
    translator: Translator;
  }>
) => {
  const risk = getYieldRiskDisplay(yieldDto);
  if (!risk) return null;
  const { t } = translator;
  return Card(h, { testId: "yield-risk-rating-summary" }).children(
    Stack(h, {
      direction: "row",
      align: "center",
      justify: "between",
      gap: 12,
    }).children(
      Stack(h, { gap: 4 }).children(
        Text(h, { variant: "label", weight: "semibold" }).children(
          t("details.risk.title")
        ),
        Text(h, { variant: "caption", tone: "muted" }).children(
          t("details.risk.rated_by", {
            source: getYieldRiskSourceLabel(risk.source, t),
          })
        )
      ),
      YieldRiskRatingActions(h, {
        risk,
        testId: "yield-risk-rating-summary__badge",
        tip,
        translator,
      })
    )
  );
};
