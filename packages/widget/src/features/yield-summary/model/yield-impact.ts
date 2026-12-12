import type BigNumber from "bignumber.js";

import type { EarnBalance } from "../../../domain/earn/balance.ts";
import { isConfidentialYield } from "../../../domain/earn/confidential.ts";
import type { PositionRate } from "../../../domain/earn/position-rate.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { isBittensorStaking } from "../../../domain/earn/yield.ts";
import {
  exactZero,
  truncateToTokenDecimals,
} from "../../../domain/finance/exact.ts";
import { equalTokens, type Token } from "../../../domain/token/token.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import {
  formatNumber,
  formatPairedTokenAmounts,
  formatTokenAmount,
  unavailableFigure,
} from "../../../shared/lib/number-format.ts";

type ImpactAction =
  | { readonly kind: "earn" }
  | {
      readonly kind: "enter" | "exit";
      readonly rate: PositionRate | null;
      readonly campaign: boolean;
      /** The estimate on just the additional deposit, including campaign limits. */
      readonly addedYearly?: BigNumber | null;
    };

/**
 * Only active principal changes. Neither unclaimed rewards, amounts already
 * leaving nor the receipt token are another copy of that principal. Earn
 * supplies the whole yield; a position action supplies its own balance group.
 */
export const getYieldImpactRows = ({
  action,
  amount,
  balances,
  token,
  translator: { t, language: locale },
  yieldDto,
}: {
  readonly action: ImpactAction;
  /** Null until the amount can be used. Keep the rows in place while typing. */
  readonly amount: BigNumber | null;
  readonly balances: ReadonlyArray<EarnBalance>;
  readonly token: Token;
  readonly translator: Translator;
  readonly yieldDto: EarnYieldWithProvider;
}) => {
  const exit = action.kind === "exit";
  // No conversion quote is available for alternative inputs or subnet stakes.
  if (
    isConfidentialYield(yieldDto) ||
    token.isPoints ||
    (!exit &&
      (!yieldDto.status.enter ||
        !equalTokens(token, yieldDto.token) ||
        isBittensorStaking(yieldDto.id) ||
        yieldDto.mechanics.fee?.deposit?.isGreaterThan(0)))
  )
    return [];

  let before = exactZero();
  let earning = true;
  for (const balance of balances) {
    if (balance.type !== "active" || balance.token.isPoints) continue;
    if (
      balance.isEncrypted ||
      (balance.shares && balance.shares._tag !== "Plain") ||
      !equalTokens(balance.token, token)
    )
      return [];
    before = before.plus(balance.amount);
    if (balance.isEarning === false) earning = false;
  }
  if (exit && before.isZero()) return [];
  const after = (() => {
    if (!amount) return null;
    const entered = truncateToTokenDecimals(amount, token.decimals);
    if (!entered.isGreaterThan(0) || (exit && entered.isGreaterThan(before)))
      return null;
    return exit ? before.minus(entered) : before.plus(entered);
  })();
  const change = (
    from: BigNumber,
    to: BigNumber | null,
    rounding: "down" | "nearest"
  ) => {
    if (!to) return unavailableFigure;
    const [first, last] = formatPairedTokenAmounts(
      [from, to],
      locale,
      rounding
    );
    // Compact formatting can hide a real change, e.g. 1M → 1M. Show only
    // enough precision to surface the change, not every digit of an estimate.
    if (first === last && !from.isEqualTo(to)) {
      const decimals = Math.max(0, -(from.minus(to).e ?? 0));
      return `${formatNumber(from, locale, decimals)} → ${formatNumber(to, locale, decimals)} ${token.symbol}`;
    }
    return `${first} → ${last} ${token.symbol}`;
  };
  const rows = [
    {
      label: t("details.impact.active"),
      value: change(before, after, "down"),
      wrap: true as const,
    },
  ];
  // Earn already shows the additional estimate, yearly and monthly. A
  // position's own rate applies to its earning principal, not a jailed stake.
  if (
    action.kind === "earn" ||
    !earning ||
    !action.rate?.earning ||
    isBittensorStaking(yieldDto.id)
  )
    return rows;
  if (action.kind === "enter" && !action.addedYearly) return rows;
  const rate = action.rate.headline.rate;
  if (!rate.isGreaterThan(0)) return rows;
  // A cap or minimum can change the rate on the existing balance. Only the
  // entry projection knows the incremental reward; never extrapolate the cap.
  if (
    action.campaign ||
    action.rate.personalized ||
    action.rate.composition?.campaign
  ) {
    if (!exit && action.addedYearly) {
      rows.push({
        label: t("details.impact.added_yearly"),
        value: after
          ? `${formatTokenAmount(action.addedYearly, locale, "nearest")} ${token.symbol}`
          : unavailableFigure,
        wrap: true,
      });
    }
    return rows;
  }
  const yearly = before.times(rate);
  const afterYearly = () => {
    if (!after) return null;
    if (exit) return after.times(rate);
    return action.addedYearly ? yearly.plus(action.addedYearly) : null;
  };
  rows.push({
    label: t("details.impact.yearly"),
    value: change(yearly, afterYearly(), "nearest"),
    wrap: true,
  });
  return rows;
};
