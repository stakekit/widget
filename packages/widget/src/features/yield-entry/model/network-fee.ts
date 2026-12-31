import type BigNumber from "bignumber.js";
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import type { ActionSimulation } from "../../../domain/earn/action-models.ts";
import { getMaxAmount } from "../../../domain/earn/stake.ts";
import { exactZero } from "../../../domain/finance/exact.ts";
import { getTokenPriceInUSD } from "../../../domain/finance/price.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { ApiInputReadError } from "../../../queries/conventions.ts";

/** A disabled Initial is not pending. Keep the same request's last usable estimate on refetch. */
const simulationRead = (
  result:
    | AsyncResult.AsyncResult<ActionSimulation, ApiInputReadError>
    | undefined
) => {
  const simulation = result
    ? Option.getOrNull(AsyncResult.value(result))
    : null;
  return {
    pending: simulation === null && result?.waiting === true,
    simulation,
  };
};

/** What an amount's action is estimated to cost the network, in its gas token. */
type NetworkFeeEstimate = Readonly<{
  readonly amount: BigNumber;
  readonly token: Token;
  /** Null without a price for the gas token. */
  readonly usd: BigNumber | null;
}>;

/**
 * The network fee line under an amount, held in place whenever a fee can
 * apply so the layout below never moves as the amount changes: the
 * estimate once it settles, `Pending` while one loads, and `Unknown` (said
 * as "—") without an amount to estimate or when the network did not price
 * it.
 */
export type NetworkFeeNote =
  | Readonly<{ readonly _tag: "Estimate"; readonly fee: NetworkFeeEstimate }>
  | Readonly<{ readonly _tag: "Pending" }>
  | Readonly<{ readonly _tag: "Unknown" }>;

/**
 * The fee line to hold under an amount; null, with no line at all, when no
 * fee can apply: the host hides gas fees, or no wallet is connected. An
 * action the network did not price, or prices at nothing, has none to state.
 */
export const getNetworkFeeEstimate = ({
  connected,
  hidden,
  prices,
  result,
}: {
  readonly connected: boolean;
  readonly hidden: boolean;
  readonly prices: Prices | null;
  readonly result:
    | AsyncResult.AsyncResult<ActionSimulation, ApiInputReadError>
    | undefined;
}): NetworkFeeNote | null => {
  if (hidden || !connected) return null;
  const { pending, simulation } = simulationRead(result);
  if (!simulation) return pending ? { _tag: "Pending" } : { _tag: "Unknown" };
  const { amount, token } = simulation.gas;
  if (!amount?.isGreaterThan(0)) return { _tag: "Unknown" };

  const usd = prices
    ? getTokenPriceInUSD({
        amount,
        baseToken: null,
        pricePerShare: null,
        prices,
        token,
      })
    : null;
  return {
    _tag: "Estimate",
    fee: { amount, token, usd: usd?.isGreaterThan(0) ? usd : null },
  };
};

/**
 * A gas-paying token must keep the API's entry reserve (which includes gas)
 * or its gas estimate. Until either is known, Max has nothing safe to fill.
 */
export const projectEntryMax = ({
  availableAmount,
  gasToken,
  hidden,
  maximum,
  result,
}: Readonly<{
  availableAmount: BigNumber | null;
  gasToken: Token | null;
  hidden: boolean;
  maximum: BigNumber | null;
  result:
    | AsyncResult.AsyncResult<ActionSimulation, ApiInputReadError>
    | undefined;
}>) => {
  const { simulation, pending } = simulationRead(result);
  const reserve = gasToken
    ? (simulation?.entryReserveEstimate ?? simulation?.gas.amount ?? null)
    : exactZero();
  const maxAmount =
    availableAmount === null || reserve === null
      ? null
      : getMaxAmount({
          availableAmount,
          gasEstimateTotal: reserve,
          integrationMaxLimit: maximum,
        });
  return {
    maxAmount,
    fillMax: maxAmount?.isGreaterThan(0)
      ? { amount: maxAmount.toFixed(), useMax: true }
      : null,
    maxGasReserveNote:
      gasToken && availableAmount
        ? getMaxGasReserveNote({
            availableAmount,
            hidden,
            maximum,
            reserve,
            reservePending: pending,
            stakeToken: gasToken,
          })
        : null,
  } as const;
};

/**
 * Said under the amount while the stake token pays the gas: what Max leaves
 * aside for it, `Pending` until that reserve is known, or `Unstated`, its
 * amount unsaid ("Max leaves some ETH for network fees"), when there is no
 * amount to state.
 */
export type MaxGasReserveNote =
  | Readonly<{
      readonly _tag: "Reserve";
      readonly amount: BigNumber;
      readonly token: Token;
    }>
  | Readonly<{ readonly _tag: "Pending"; readonly token: Token }>
  | Readonly<{ readonly _tag: "Unstated"; readonly token: Token }>;

/**
 * The Max reserve line, held whether or not Max filled the amount so typing
 * never moves the layout: only for a balance in the gas token Max must
 * leave some of. Once held, it stays through every settled state, so the
 * layout never moves as the reserve settles: its amount is unsaid when the
 * host hides gas fees, when the reserve settled unknown or at nothing, and
 * when a yield's own maximum, not the reserve, holds Max under the balance.
 * The reserve is keyed by the balance, so the line only comes or goes as
 * the balance or the yield changes.
 */
const getMaxGasReserveNote = ({
  availableAmount,
  hidden,
  maximum,
  reserve,
  reservePending,
  stakeToken,
}: {
  readonly availableAmount: BigNumber;
  readonly hidden: boolean;
  /** The yield's own maximum, if it has one. */
  readonly maximum: BigNumber | null;
  /** Null while unknown. */
  readonly reserve: BigNumber | null;
  /** The reserve's estimate is loading, with none settled yet. */
  readonly reservePending: boolean;
  readonly stakeToken: Token;
}): MaxGasReserveNote => {
  const unstated = { _tag: "Unstated", token: stakeToken } as const;
  if (hidden) return unstated;
  if (reserve === null) {
    return reservePending ? { _tag: "Pending", token: stakeToken } : unstated;
  }
  if (!reserve.isGreaterThan(0)) return unstated;
  if (maximum?.isLessThan(availableAmount.minus(reserve))) return unstated;
  return { _tag: "Reserve", amount: reserve, token: stakeToken };
};
