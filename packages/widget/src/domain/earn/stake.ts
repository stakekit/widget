import BigNumber from "bignumber.js";

import {
  exactDecimal,
  exactZero,
  roundUpToTokenDecimals,
} from "../finance/exact.ts";
import { equalTokens, type Token } from "../token/token.ts";
import { isConfidentialYield } from "./confidential.ts";
import type { EarnYieldWithProvider } from "./yield-schema.ts";
import { getYieldActionArg, isBittensorStaking } from "./yield.ts";

export const stakeTokenSameAsGasToken = ({
  stakeToken,
  yieldDto,
}: {
  stakeToken: Token;
  yieldDto: EarnYieldWithProvider;
}) => equalTokens(stakeToken, yieldDto.mechanics.gasFeeToken);

export const getMaxAmount = ({
  availableAmount,
  gasEstimateTotal,
  integrationMaxLimit,
}: {
  availableAmount: BigNumber;
  gasEstimateTotal: BigNumber;
  integrationMaxLimit: BigNumber | null;
}) =>
  BigNumber.max(
    BigNumber.min(
      integrationMaxLimit ?? exactDecimal(Number.POSITIVE_INFINITY),
      availableAmount.minus(gasEstimateTotal)
    ),
    exactZero()
  );

export const isForceMaxAmount = (
  args:
    | {
        readonly minimum?: BigNumber | null;
        readonly maximum?: BigNumber | null;
      }
    | null
    | undefined
) => (args?.minimum?.isEqualTo(-1) && args.maximum?.isEqualTo(-1)) === true;

export const isYieldActionAmountEditable = (
  yieldDto: EarnYieldWithProvider,
  type: "enter" | "exit"
) => {
  // Confidential vaults take the amount encrypted, never as plain `amount`.
  if (isConfidentialYield(yieldDto)) {
    return getYieldActionArg(yieldDto, type, "encryptedAmount") != null;
  }
  const amountArgument = getYieldActionArg(yieldDto, type, "amount");
  return amountArgument != null && !isForceMaxAmount(amountArgument);
};

type EnterAmountConstraint =
  | { readonly type: "force-max" }
  | {
      readonly maximum: BigNumber | null;
      readonly minimum: BigNumber;
      readonly type: "range";
    };

export const getEnterAmountConstraint = (
  yieldDto: EarnYieldWithProvider,
  selectedYieldHasActivePosition: boolean
): EnterAmountConstraint => {
  const amountArgument = getYieldActionArg(yieldDto, "enter", "amount");

  if (isForceMaxAmount(amountArgument)) {
    return { type: "force-max" };
  }

  const maximum = amountArgument?.maximum ?? exactZero();

  return {
    maximum: maximum.isGreaterThan(0) ? maximum : null,
    minimum: getMinStakeAmount(yieldDto, selectedYieldHasActivePosition),
    type: "range",
  };
};

/**
 * The amount argument minimum is the backend's `subsequentMinimum ?? minimum`,
 * so first entries read `entryLimits.minimum` and holders read
 * `entryLimits.subsequentMinimum`, each falling back toward the argument.
 */
export const getMinStakeAmount = (
  yieldDto: EarnYieldWithProvider,
  selectedYieldHasActivePosition: boolean
) => {
  const entryLimits = yieldDto.mechanics.entryLimits;
  const firstEntryMin =
    entryLimits?.minimum ??
    getYieldActionArg(yieldDto, "enter", "amount")?.minimum ??
    exactZero();

  return selectedYieldHasActivePosition
    ? (entryLimits?.subsequentMinimum ?? firstEntryMin)
    : firstEntryMin;
};

/**
 * The least amount an exit takes, in the token it is entered in and rounded up
 * to what that token can hold. Bittensor's minimum is in TAO while a subnet's
 * stake is in its own token, priced in TAO; that price can be hours old, so
 * the API may take less or ask for more.
 */
export const getMinUnstakeAmount = ({
  pricePerShare,
  tokenDecimals,
  yieldDto,
}: {
  readonly pricePerShare: BigNumber | null;
  readonly tokenDecimals: number;
  readonly yieldDto: EarnYieldWithProvider;
}) => {
  const integrationMin =
    getYieldActionArg(yieldDto, "exit", "amount")?.minimum ?? exactZero();
  const minimum =
    pricePerShare?.isGreaterThan(0) && isBittensorStaking(yieldDto.id)
      ? integrationMin.dividedBy(pricePerShare)
      : integrationMin;

  return roundUpToTokenDecimals(minimum, tokenDecimals);
};
