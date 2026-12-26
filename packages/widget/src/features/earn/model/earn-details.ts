import type { TFunction } from "i18next";

import type { YieldCategory } from "../../../domain/earn/contract.ts";
import type { SelectedValidators } from "../../../domain/earn/reward-rate.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getExtendedYieldType,
  getYieldCategory,
  isYieldValidatorSelectionRequired,
} from "../../../domain/earn/yield.ts";
import {
  getYieldFacts,
  getYieldFigures,
  type YieldFact,
  type YieldFactId,
  type YieldFactValue,
} from "../../yield-presentation/index.ts";

/** One of the Earn details' metric cards: a promoted yield fact. */
export type EarnDetailsMetricCard = Readonly<{
  id: YieldFactId;
  label: string;
  subValue?: string | undefined;
  value: YieldFactValue;
}>;

type EarnDetailsHeaderBadge = Readonly<{
  label: string;
  tone: "default" | "auto";
}>;

/** The facts a category's metric cards lead with, in order of priority. */
const kpiPriorities = {
  stake: [
    "reward-rate",
    "min-stake",
    "cooldown",
    "warmup",
    "lockup",
    "withdrawal",
    "risk",
  ],
  defi: [
    "reward-rate",
    "tvl",
    "withdrawal",
    "status",
    "average-position",
    "risk",
  ],
  rwa: ["reward-rate", "status", "tvl", "average-position", "lockup", "risk"],
} as const satisfies Record<
  Exclude<YieldCategory, null>,
  ReadonlyArray<YieldFactId>
>;

const maxMetricCards = 3;

/**
 * Whether the details draw a reward-rate history: not for a yield whose rate
 * depends on the validators chosen.
 */
export const canPresentRewardRateHistory = (yieldDto: EarnYieldWithProvider) =>
  !isYieldValidatorSelectionRequired(yieldDto);

/**
 * Up to three facts in the category's priority, notable ones first, kept in
 * the yield's own fact order.
 */
const getPromotedFacts = (
  facts: ReadonlyArray<YieldFact>,
  category: YieldCategory | null
): ReadonlyArray<YieldFact> => {
  const priority: ReadonlyArray<YieldFactId> = category
    ? kpiPriorities[category]
    : kpiPriorities.defi;
  const factsById = new Map(facts.map((fact) => [fact.id, fact]));
  const orderedFacts = priority.flatMap((id) => {
    const fact = factsById.get(id);
    return fact ? [fact] : [];
  });
  const primaryFacts = orderedFacts
    .filter((fact) => fact.notable)
    .slice(0, maxMetricCards);
  const primaryFactIds = new Set(primaryFacts.map((fact) => fact.id));
  const fallbackFacts = orderedFacts
    .filter((fact) => !primaryFactIds.has(fact.id))
    .slice(0, maxMetricCards - primaryFacts.length);
  const promotedIds = new Set(
    [...primaryFacts, ...fallbackFacts].map((fact) => fact.id)
  );
  return facts.filter((fact) => promotedIds.has(fact.id));
};

/** The chosen validators' names, or else the yield's provider. */
const getSelectedProviderName = (
  selectedValidators: SelectedValidators | null,
  yieldDto: EarnYieldWithProvider
) => {
  const validators = selectedValidators ? [...selectedValidators.values()] : [];
  return validators.length > 0
    ? validators
        .map((validator) => validator.name ?? validator.address)
        .join(", ")
    : (yieldDto.provider?.name ?? yieldDto.providerId);
};

const getHeaderBadges = (
  yieldDto: EarnYieldWithProvider,
  t: TFunction
): ReadonlyArray<EarnDetailsHeaderBadge> => {
  const yieldType = getExtendedYieldType(yieldDto);
  const badges: Array<EarnDetailsHeaderBadge> = [];
  if (yieldType === "native_staking") {
    badges.push({ label: t("earn_details.native"), tone: "default" });
  }
  if (yieldType === "pooled_staking") {
    badges.push({ label: t("earn_details.pooled"), tone: "default" });
  }
  if (yieldType === "restaking") {
    badges.push({ label: t("yield_types.restaking.title"), tone: "default" });
  }
  if (yieldDto.mechanics.requirements?.kycRequired) {
    badges.push({ label: t("earn_details.kyc"), tone: "default" });
  }
  if (
    getYieldCategory(yieldDto) === "stake" &&
    yieldDto.mechanics.rewardClaiming === "auto"
  ) {
    badges.push({ label: t("earn_details.auto_compound"), tone: "auto" });
  }
  return badges;
};

/**
 * The Earn details pane: the facts its metric cards lead with, and the facts
 * its yield-facts section leaves out because the metric cards show them
 * already.
 */
export const getEarnDetailsModel = ({
  locale,
  selectedValidators = null,
  t,
  yieldDto,
}: {
  readonly locale: string;
  readonly selectedValidators?: SelectedValidators | null;
  readonly t: TFunction;
  readonly yieldDto: EarnYieldWithProvider;
}) => {
  const yieldCategory = getYieldCategory(yieldDto);
  const facts = getYieldFacts({ locale, selectedValidators, t, yieldDto });
  const promotedFacts = getPromotedFacts(facts, yieldCategory);
  return {
    figures: getYieldFigures({ locale, selectedValidators, t, yieldDto }),
    headerBadges: getHeaderBadges(yieldDto, t),
    isStakeCategory: yieldCategory === "stake",
    metricCards: promotedFacts.map((fact): EarnDetailsMetricCard => ({
      id: fact.id,
      label: fact.label,
      subValue: fact.subValue,
      value: fact.value,
    })),
    omittedYieldFacts: promotedFacts.map((fact) => fact.id),
    providerName: getSelectedProviderName(selectedValidators, yieldDto),
  };
};
