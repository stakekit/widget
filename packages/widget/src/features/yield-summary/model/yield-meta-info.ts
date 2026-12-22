import type { DateTime } from "effect";
import type { TFunction } from "i18next";

import { getConfidentialIncentivesUrl } from "../../../domain/earn/confidential-incentives.ts";
import { isConfidentialYield } from "../../../domain/earn/confidential.ts";
import type { ValidatorInput } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getExtendedYieldType,
  getYieldRewardTokens,
  hasYieldFeeConfigurationEnabled,
  isEthenaUsdeStaking,
} from "../../../domain/earn/yield.ts";
import type { Token } from "../../../domain/token/token.ts";
import {
  formatNextBatchTiming,
  formatYieldWait,
  getNextBatchCopyOptions,
  getWithdrawalTiming,
} from "../../yield-presentation/index.ts";

/** A selected validator, named by its name or else its address. */
export type YieldMetaValidator = {
  [Key in keyof Pick<ValidatorInput, "name" | "address">]?: ValidatorInput[Key];
};

/** Copy whose `link0` slot links to `href`, e.g. a vault's "Learn more". */
export type YieldMetaLinkedCopy = Readonly<{
  readonly i18nKey: "details.confidential_incentives";
  readonly href: string;
}>;

/** What entering and exiting a yield means for its holder, as notes. */
export type YieldMetaInfo = Readonly<{
  readonly confidentialIncentives: YieldMetaLinkedCopy | null;
  readonly description: string | null;
  readonly earnPeriod: string | null;
  readonly earnRewards: string | null;
  readonly extra: string | null;
  readonly lockupPeriod: string | null;
  readonly withdrawal: string | null;
}>;

export const emptyYieldMetaInfo: YieldMetaInfo = {
  confidentialIncentives: null,
  description: null,
  earnPeriod: null,
  earnRewards: null,
  extra: null,
  lockupPeriod: null,
  withdrawal: null,
};

type VaultDescriptionContext =
  | "confidential"
  | "with_fee_configuration"
  | "ethena_usde";

/** The yield's facts every type's notes read. */
type MetaFacts = Readonly<{
  readonly confidential: boolean;
  readonly hasFeeConfiguration: boolean;
  /** Without one the copy drops its "you'll receive" clause. */
  readonly hasReceivedToken: boolean;
  readonly manualClaiming: boolean;
  readonly now: DateTime.Utc | null;
  readonly providerName: string;
  /** How often rewards arrive, named to follow "each": "day". */
  readonly rewardSchedule: string;
  readonly rewardTokens: string;
  readonly stakeToken: string;
  readonly t: TFunction;
  /** How long before a deposit earns, such as "6 hours"; null when at once. */
  readonly warmup: string | null;
  readonly yieldDto: EarnYieldWithProvider;
}>;

type TypeNotes = Pick<
  YieldMetaInfo,
  "description" | "earnPeriod" | "earnRewards"
>;

const getProviderName = ({
  t,
  validators,
  yieldDto,
}: {
  readonly t: TFunction;
  readonly validators: ReadonlyArray<YieldMetaValidator>;
  readonly yieldDto: EarnYieldWithProvider;
}) => {
  const validator =
    validators.find((v) => !!(v.name ?? v.address)) ?? validators[0];
  if (validator) {
    return t("details.selected_validators", {
      providerName: validator.name ?? validator.address,
      count: validators.length - 1,
    });
  }
  return yieldDto.provider ? yieldDto.provider.name : yieldDto.metadata.name;
};

const getConfidentialIncentives = (
  yieldDto: EarnYieldWithProvider
): YieldMetaLinkedCopy | null => {
  const href = getConfidentialIncentivesUrl(yieldDto);
  return href ? { i18nKey: "details.confidential_incentives", href } : null;
};

const getStakingNotes = ({
  manualClaiming,
  rewardSchedule,
  t,
  warmup,
}: MetaFacts): TypeNotes => ({
  description: null,
  earnPeriod:
    warmup === null
      ? null
      : t("details.native_staking.earn_after_warmup", { duration: warmup }),
  earnRewards: manualClaiming
    ? t("details.native_staking.earn_rewards_manual", { rewardSchedule })
    : t("details.native_staking.earn_rewards_auto", { rewardSchedule }),
});

const getLendDescription = ({
  hasFeeConfiguration,
  hasReceivedToken,
  providerName,
  rewardTokens,
  stakeToken,
  t,
}: MetaFacts) => {
  if (providerName.includes("Compound")) {
    return hasReceivedToken
      ? t("details.lend.description_compound", { stakeToken, rewardTokens })
      : t("details.lend.description_compound_without_receipt", { stakeToken });
  }
  const feeContext = hasFeeConfiguration
    ? ({ context: "with_fee_configuration" } as const)
    : {};
  return hasReceivedToken
    ? t("details.lend.description", {
        stakeToken,
        rewardTokens,
        providerName,
        ...feeContext,
      })
    : t("details.lend.description_without_receipt", {
        stakeToken,
        providerName,
        ...feeContext,
      });
};

const getLendingNotes = (facts: MetaFacts): TypeNotes => {
  const { manualClaiming, rewardSchedule, t, warmup } = facts;
  return {
    description: getLendDescription(facts),
    earnPeriod:
      warmup === null
        ? null
        : t("details.lend.earn_after_warmup", { duration: warmup }),
    earnRewards: manualClaiming
      ? t("details.lend.earn_interest_manual", { rewardSchedule })
      : t("details.lend.earn_interest_auto", { rewardSchedule }),
  };
};

const getVaultDescriptionContext = ({
  confidential,
  hasFeeConfiguration,
  yieldDto,
}: MetaFacts): VaultDescriptionContext | undefined => {
  if (confidential) return "confidential";
  if (hasFeeConfiguration) return "with_fee_configuration";
  if (isEthenaUsdeStaking(yieldDto.id)) return "ethena_usde";
  return undefined;
};

const getVaultDescription = (facts: MetaFacts) => {
  const { hasReceivedToken, rewardTokens, stakeToken, t } = facts;
  const context = getVaultDescriptionContext(facts);
  if (hasReceivedToken) {
    return t("details.vault.description", {
      stakeToken,
      depositToken: rewardTokens,
      ...(context === undefined ? {} : { context }),
    });
  }
  // Ethena's description is only its receive clause.
  if (context === undefined || context === "ethena_usde") {
    return t("details.vault.description_without_receipt", { stakeToken });
  }
  return t("details.vault.description_without_receipt", {
    stakeToken,
    context,
  });
};

/** i18n options naming when the yield's next `side` batch runs. */
const nextBatchCopyOptions = (
  { now, t, yieldDto }: MetaFacts,
  side: "subscription" | "redemption"
) => getNextBatchCopyOptions(formatNextBatchTiming({ now, side, t, yieldDto }));

// Confidential vaults settle deposits and private withdrawals in batches.
const getVaultEarnPeriod = (facts: MetaFacts) => {
  const { confidential, t, warmup } = facts;
  if (confidential) {
    return t(
      "details.vault.earn_after_batch",
      nextBatchCopyOptions(facts, "subscription")
    );
  }
  return warmup === null
    ? null
    : t("details.vault.earn_after_warmup", { duration: warmup });
};

/** The current exit status wins over a normal schedule or cooldown. */
const getWithdrawalNote = (facts: MetaFacts) => {
  const { confidential, now, rewardTokens, t, yieldDto } = facts;
  if (!yieldDto.status.exit) {
    return getExtendedYieldType(yieldDto) === "restaking" && rewardTokens
      ? t("details.restake.withdrawn_not_available", { rewardTokens })
      : t("details.impact.unavailable");
  }
  if (confidential) {
    return t(
      "details.vault.withdrawn_time_confidential",
      nextBatchCopyOptions(facts, "redemption")
    );
  }
  const timing = getWithdrawalTiming({ now, t, yieldDto });
  if (!timing) return t("details.impact.available");
  if (timing.kind === "batch")
    return t("details.impact.batch", { timing: timing.value });
  return timing.kind === "duration"
    ? t("details.impact.withdrawal_time", { duration: timing.value })
    : t("details.impact.no_cooldown");
};

const getVaultNotes = (facts: MetaFacts): TypeNotes => {
  const { manualClaiming, rewardSchedule, t } = facts;
  return {
    description: getVaultDescription(facts),
    earnPeriod: getVaultEarnPeriod(facts),
    earnRewards: manualClaiming
      ? t("details.vault.earn_yield_manual", { rewardSchedule })
      : t("details.vault.earn_yield_auto", { rewardSchedule }),
  };
};

const getRestakingNotes = (facts: MetaFacts): TypeNotes => {
  const {
    hasReceivedToken,
    manualClaiming,
    rewardSchedule,
    rewardTokens,
    stakeToken,
    t,
    warmup,
  } = facts;
  return {
    description: hasReceivedToken
      ? t("details.restake.description", { stakeToken, rewardTokens })
      : t("details.restake.description_without_receipt", { stakeToken }),
    earnPeriod:
      warmup === null
        ? null
        : t("details.restake.earn_after_warmup", { duration: warmup }),
    earnRewards: manualClaiming
      ? t("details.restake.earn_rewards_manual", { rewardSchedule })
      : t("details.restake.earn_rewards_auto", { rewardSchedule }),
  };
};

const getTypeNotes = (facts: MetaFacts): TypeNotes | null => {
  switch (getExtendedYieldType(facts.yieldDto)) {
    case "staking":
    case "liquid_staking":
    case "native_staking":
    case "pooled_staking":
      return getStakingNotes(facts);
    case "lending":
      return getLendingNotes(facts);
    case "vault":
    case "fixed_yield":
    case "real_world_asset":
    case "concentrated_liquidity_pool":
    case "liquidity_pool":
      return getVaultNotes(facts);
    case "restaking":
      return getRestakingNotes(facts);
    default:
      return null;
  }
};

/**
 * The notes on what staking `token` into the yield means: how it is
 * described, when it earns, how rewards arrive, and when it can be withdrawn.
 * A confidential vault's incentives note is linked copy for the view to render.
 * With `now`, a confidential vault's batch notes name the next batch's timing.
 */
export const getYieldMetaInfo = ({
  now,
  t,
  token,
  validators,
  yieldDto,
}: {
  readonly now: DateTime.Utc | null;
  readonly t: TFunction;
  readonly token: Token;
  readonly validators: ReadonlyArray<YieldMetaValidator>;
  readonly yieldDto: EarnYieldWithProvider;
}): YieldMetaInfo => {
  const stakeToken = token.symbol;

  const rewardTokens = getYieldRewardTokens(yieldDto)
    .filter((rewardToken) => !rewardToken.isPoints)
    .map((rewardToken) => rewardToken.symbol)
    .join(", ");
  const facts: MetaFacts = {
    confidential: isConfidentialYield(yieldDto),
    hasFeeConfiguration: hasYieldFeeConfigurationEnabled(yieldDto),
    hasReceivedToken: rewardTokens.length > 0,
    manualClaiming: yieldDto.mechanics.rewardClaiming === "manual",
    now,
    providerName: getProviderName({ t, validators, yieldDto }),
    rewardSchedule: t(
      `earn_details.reward_schedules.${yieldDto.mechanics.rewardSchedule}`
    ),
    rewardTokens,
    stakeToken,
    t,
    warmup: formatYieldWait(yieldDto.mechanics.warmupPeriod?.seconds, t),
    yieldDto,
  };
  const notes = getTypeNotes(facts);
  const lockup = formatYieldWait(yieldDto.mechanics.lockupPeriod?.seconds, t);
  return {
    ...(notes ?? emptyYieldMetaInfo),
    withdrawal: getWithdrawalNote(facts),
    confidentialIncentives: getConfidentialIncentives(yieldDto),
    extra: yieldDto.token.network === "tezos" ? t("details.extra_tezos") : null,
    lockupPeriod: lockup
      ? t("details.impact.lockup", { duration: lockup })
      : null,
  };
};
