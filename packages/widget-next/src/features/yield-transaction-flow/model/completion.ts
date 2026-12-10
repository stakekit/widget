/**
 * What a finished Yield flow reports on Complete (spec §5): an exit's
 * amount, payout and unlock, and the position the flow leads to. Copied from
 * the old package's `completion.ts`, over the Review intakes.
 */
import type BigNumber from "bignumber.js";
import { DateTime } from "effect";

import type { EarnBalance } from "../../../domain/earn/balance.ts";
import { getConfidentialActionKind } from "../../../domain/earn/confidential.ts";
import type { EarnValidator } from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getYieldCooldownDuration } from "../../../domain/earn/yield.ts";
import { exactDecimal } from "../../../domain/finance/exact.ts";
import type { BalanceDataKey } from "../../../domain/portfolio/positions.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { YieldFlowIntake } from "./review.ts";

type ExitFlow = Extract<YieldFlowIntake, { _tag: "Exit" }>;

export type ExitCompletion = Readonly<{
  amount: BigNumber;
  /** The exit only joined the next redemption batch. */
  batched: boolean;
  /** What the exit pays out in, when it is not the default. */
  receiveToken: ExitFlow["intake"]["receiveToken"];
  /** The Exit Unit's token, which the amount is in. */
  token: Token;
}>;

/** What a finished exit reports: what Review showed. */
export const exitCompletion = (
  { intake }: ExitFlow,
  yieldDto: EarnYieldWithProvider
): ExitCompletion => ({
  amount: exactDecimal(intake.request.arguments?.amount ?? 0),
  batched:
    getConfidentialActionKind(yieldDto, {
      intent: "exit",
      rawArguments: intake.request.arguments ?? null,
      type: "UNSTAKE",
    }) === "privateExit",
  receiveToken: intake.receiveToken,
  token: intake.unstakeToken,
});

/**
 * When an exit's funds unlock: the latest date the API gives the position's
 * exiting balances after the exit completed, else the completion plus the
 * yield's cooldown. Null for a batched exit, whose batch says when instead,
 * or one without a cooldown.
 */
export const exitUnlockDate = ({
  balances,
  batched,
  completedAt,
  yieldDto,
}: Readonly<{
  balances: ReadonlyArray<Pick<EarnBalance, "date" | "type">>;
  batched: boolean;
  /** When the exit's workflow completed, so the date does not drift. */
  completedAt: DateTime.Utc;
  yieldDto: EarnYieldWithProvider;
}>): DateTime.Utc | null => {
  if (batched) return null;
  const apiDate = balances.reduce<DateTime.Utc | null>(
    (latest, { date, type }) =>
      type === "exiting" &&
      date &&
      DateTime.isGreaterThan(date, completedAt) &&
      (!latest || DateTime.isGreaterThan(date, latest))
        ? date
        : latest,
    null
  );
  if (apiDate) return apiDate;
  const cooldown = getYieldCooldownDuration(yieldDto);
  return cooldown ? DateTime.addDuration(completedAt, cooldown) : null;
};

const validatorsBalanceId = (
  validators: ReadonlyArray<EarnValidator>
): BalanceDataKey => {
  const [only, ...others] = validators;
  if (!only) return "default";
  return others.length > 0 ? "validators" : `validator::${only.key}`;
};

/**
 * The position balance a finished flow leads to, among the balances the
 * portfolio holds for its yield: a position page's own balance (`position`),
 * or the one the flow's validators stake into. A flow without validators
 * falls back to the yield's only balance; a flow with validators to the only
 * balance one of them holds, never another validator's. Null without one.
 */
export const positionBalanceIdOf = (
  {
    position,
    validators,
  }: Readonly<{
    /** The balance of the position page the flow started from; null from Earn. */
    position: BalanceDataKey | null;
    validators: ReadonlyArray<EarnValidator>;
  }>,
  balanceIds: ReadonlyArray<BalanceDataKey>
): BalanceDataKey | null => {
  if (position !== null) {
    return balanceIds.includes(position) ? position : null;
  }
  const preferred = validatorsBalanceId(validators);
  if (balanceIds.includes(preferred)) return preferred;
  const validatorBalanceIds = new Set(
    validators.map((validator): BalanceDataKey => `validator::${validator.key}`)
  );
  const candidates =
    validators.length === 0
      ? balanceIds
      : balanceIds.filter((balanceId) => validatorBalanceIds.has(balanceId));
  const [only, ...others] = candidates;
  return only && others.length === 0 ? only : null;
};
