/**
 * The facts and fees a Yield Review lists, copied from the old package's
 * `yield-transaction-flow/ui/review/hooks/review-facts.ts` and
 * `model/fee.ts`, reshaped as rows for `ReviewSummary`.
 */
import type BigNumber from "bignumber.js";
import { Duration } from "effect";
import type { TFunction } from "i18next";

import type { DirectTransaction } from "../../../domain/action/direct-transaction.ts";
import type { TransactionType } from "../../../domain/action/rules.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import {
  getYieldCooldownDuration,
  getYieldLockupDuration,
} from "../../../domain/earn/yield.ts";
import { getTokenPriceInUSD } from "../../../domain/finance/price.ts";
import { Prices } from "../../../domain/finance/prices.ts";
import type { Token } from "../../../domain/token/token.ts";
import { sentenceCaseEnumValue } from "../../../shared/lib/formatters.ts";
import {
  formatRoundedPercent,
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import {
  formatCooldownDays,
  formatDailyBatch,
} from "../../yield-presentation/index.ts";

/** One fact of a review, such as what the action returns. */
export type ReviewFact = Readonly<{
  label: string;
  caption?: string | undefined;
  logo?:
    | Readonly<{
        src?: string | undefined;
        name: string;
        shape?: "round" | "square";
      }>
    | undefined;
  testId?: string | undefined;
}> &
  (
    | Readonly<{ value: string; loading?: never }>
    | Readonly<{ loading: true; value?: never }>
  );

/** A yield's fee as Review lists it. */
export type ReviewFee = Readonly<{
  /** Its percent, such as "0.5%". */
  inPercentage: string;
  /** Its amount with the USD value, such as "0.01 ETH ($25.00)"; empty without an amount. */
  inUSD: string;
  explanation: string;
  label: string;
}>;

/**
 * A fee in its token, such as "0.01 ETH", followed by its USD value when its
 * price is known, such as "0.01 ETH ($25.00)". Null without an amount.
 */
export const formatFeeWithUsd = ({
  amount,
  locale,
  prices,
  token,
}: {
  readonly amount: BigNumber | null;
  readonly locale: string;
  readonly prices: Prices | null;
  readonly token: Token;
}): string | null => {
  if (!amount) return null;

  const usd = getTokenPriceInUSD({
    amount,
    baseToken: null,
    pricePerShare: null,
    prices: prices ?? new Prices(new Map()),
    token,
  });
  const fee = `${formatTokenAmount(amount, locale, "up")} ${token.symbol}`;

  return usd.isGreaterThan(0) ? `${fee} (${formatUsd(usd, locale)})` : fee;
};

/**
 * A yield fee as the Review lists it: its percent, its amount with the USD
 * value, and its label and explanation; null when the yield charges none.
 */
export const localizeReviewFee = ({
  fee,
  locale,
  prices,
  t,
  token,
  type,
}: {
  readonly fee: Readonly<{ amount: BigNumber; ratio: BigNumber }> | null;
  readonly locale: string;
  readonly prices: Prices | null;
  readonly t: TFunction;
  readonly token: Token;
  readonly type: "deposit" | "withdrawal" | "management" | "performance";
}): ReviewFee | null =>
  fee
    ? {
        inPercentage: formatRoundedPercent(fee.ratio, locale),
        inUSD:
          formatFeeWithUsd({ amount: fee.amount, locale, prices, token }) ?? "",
        explanation: t(`review.${type}_fee_explanation`),
        label: t(`review.${type}_fee`),
      }
    : null;

/** A token amount's USD value; null when it or its price is unknown. */
export const getReviewUsdValue = ({
  amount,
  prices,
  token,
}: {
  readonly amount: BigNumber | null;
  readonly prices: Prices | null;
  readonly token: Token;
}): BigNumber | null => {
  if (!amount || !prices) return null;
  const usd = getTokenPriceInUSD({
    amount,
    baseToken: null,
    pricePerShare: null,
    prices,
    token,
  });
  return usd.isGreaterThan(0) ? usd : null;
};

/** Says the network fee takes much of what the action is worth. */
export type FeeWarning = Readonly<{ message: string; title: string }>;

/**
 * A warning when the network fee takes at least half of what the action is
 * worth: claiming rewards the fee eats, or moving an amount it eats. Without
 * both USD values nothing compares, so nothing warns.
 */
export const getNetworkFeeWarning = ({
  feeUsd,
  subject,
  t,
  valueUsd,
}: {
  readonly feeUsd: BigNumber | null;
  /** `rewards` for claiming rewards, `amount` for any other action. */
  readonly subject: "amount" | "rewards";
  readonly t: TFunction;
  readonly valueUsd: BigNumber | null;
}): FeeWarning | null => {
  if (!feeUsd || !valueUsd?.isGreaterThan(0)) return null;
  if (feeUsd.isLessThan(valueUsd.dividedBy(2))) return null;
  const extent = feeUsd.isGreaterThanOrEqualTo(valueUsd) ? "exceeds" : "half";
  return {
    message: t(`review.fee_warning.${subject}_${extent}`),
    title: t("review.fee_warning.title"),
  };
};

const formatTransactionTypeLabel = (
  type: TransactionType | "DECRYPT" | "ENCRYPT" | "RESET_APPROVAL",
  t: TFunction
) => t(`steps.tx_type.${type}`, { defaultValue: sentenceCaseEnumValue(type) });

/**
 * How many wallet signatures the flow still takes, and what each signs.
 * Waits while they are worked out; nothing once none could be.
 */
export const getSignaturesFact = ({
  loading,
  t,
  transactions,
}: {
  readonly loading: boolean;
  readonly t: TFunction;
  readonly transactions: ReadonlyArray<
    TransactionType | DirectTransaction["type"]
  > | null;
}): ReviewFact | null => {
  const label = t("review.signatures");
  if (loading) return { label, loading: true, testId: "review-signatures" };
  if (!transactions || transactions.length === 0) return null;

  return {
    caption: transactions
      .map((type) => formatTransactionTypeLabel(type, t))
      .join(", "),
    label,
    testId: "review-signatures",
    value: String(transactions.length),
  };
};

type ReviewValidator = Readonly<{
  readonly logo?: string | undefined;
  readonly name: string;
}>;

/**
 * A Redelegation's two ends: the validator it leaves and the one it moves
 * to, each with its logo; nothing for an action that moves nowhere.
 */
export const getRedelegationFacts = ({
  from,
  t,
  to,
}: {
  readonly from: ReadonlyArray<ReviewValidator>;
  readonly t: TFunction;
  readonly to: ReadonlyArray<ReviewValidator>;
}): ReadonlyArray<ReviewFact> => {
  if (to.length === 0) return [];
  const fact = (
    end: "from" | "to",
    validators: ReadonlyArray<ReviewValidator>
  ): ReviewFact => {
    const [first] = validators;
    const value = validators.map(({ name }) => name).join(", ");
    return {
      label: t(`review.redelegate_${end}`),
      ...(first
        ? {
            logo: {
              name: first.name,
              shape: "square" as const,
              ...(first.logo ? { src: first.logo } : {}),
            },
          }
        : {}),
      testId: `review-redelegate-${end}`,
      value,
    };
  };
  return [fact("from", from), fact("to", to)];
};

/**
 * A period to the unit that keeps it honest: whole days from a day up,
 * otherwise hours, otherwise minutes, each rounded up below a day so a short
 * period never reads as none.
 */
const formatPeriod = (period: Duration.Duration, t: TFunction) => {
  if (Duration.isGreaterThanOrEqualTo(period, Duration.days(1))) {
    return formatCooldownDays(Math.round(Duration.toDays(period)), t);
  }
  if (Duration.isGreaterThanOrEqualTo(period, Duration.hours(1))) {
    return t("position_details.duration.hours", {
      count: Math.ceil(Duration.toHours(period)),
    });
  }
  return t("position_details.duration.minutes", {
    count: Math.max(Math.ceil(Duration.toMinutes(period)), 1),
  });
};

/**
 * How long leaving the yield takes: its redemption batch, its cooldown, or
 * instant.
 */
export const getUnlockPeriodFact = (
  yieldDto: EarnYieldWithProvider,
  t: TFunction
): ReviewFact => {
  const cooldown = getYieldCooldownDuration(yieldDto);

  return {
    label: t("review.unlock_period"),
    testId: "review-unlock-period",
    value:
      formatDailyBatch({ side: "redemption", t, yieldDto }) ??
      (cooldown ? formatPeriod(cooldown, t) : formatCooldownDays(0, t)),
  };
};

/** How long a deposit stays locked before it can be exited; null without. */
export const getLockupPeriodFact = (
  yieldDto: EarnYieldWithProvider,
  t: TFunction
): ReviewFact | null => {
  const lockup = getYieldLockupDuration(yieldDto);

  return lockup
    ? {
        label: t("review.lockup_period"),
        testId: "review-lockup-period",
        value: formatPeriod(lockup, t),
      }
    : null;
};

/** Where the amount goes or comes from: the yield, and who provides it. */
export const formatReviewDestination = ({
  providerName,
  t,
  yieldName,
}: {
  readonly providerName: string | undefined;
  readonly t: TFunction;
  readonly yieldName: string;
}) =>
  providerName && providerName !== yieldName
    ? t("review.destination", { providerName, yieldName })
    : yieldName;
