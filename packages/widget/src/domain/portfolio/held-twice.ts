import type BigNumber from "bignumber.js";

import type { SupplyBalance } from "../borrow/borrow-account-snapshot.ts";
import type { MarketPosition } from "../borrow/market-position.ts";
import type { EarnBalance } from "../earn/balance.ts";
import type { EarnYieldWithProvider } from "../earn/yield-schema.ts";
import { sumExact } from "../finance/exact.ts";
import { sameTokenContract } from "../token/token.ts";

type EarnHolding = Readonly<{
  balances: ReadonlyArray<EarnBalance>;
  yieldDto: EarnYieldWithProvider;
}>;

/**
 * Whether a Yield lends into a pool that gives the wallet its receipt token.
 * One without an output token, such as Aave v4, is another pool of the same
 * provider; one with a share price is an allocator vault, which holds the
 * receipt token itself.
 */
const givesPoolReceipt = ({
  mechanics,
  outputToken,
  state,
}: EarnYieldWithProvider) =>
  mechanics.type === "lending" &&
  outputToken !== undefined &&
  !state?.pricePerShareState;

/** Whether an Earn balance is what a pool account reads as `supply`. */
const isSuppliedBalance = (
  balance: EarnBalance,
  supply: SupplyBalance,
  { market }: MarketPosition
) =>
  balance.type === "active" &&
  balance.shareToken === undefined &&
  sameTokenContract(balance.token, {
    network: market.network,
    address: supply.tokenAddress,
  });

/**
 * The USD value one owner's Earn and Borrow positions both count: a deposit
 * lent into a pool through Earn is also that pool account's supply. The APIs
 * name no common pool, so the two match on provider, network and token; one
 * that may be another holding is left out. The two are read apart, so the
 * lower value is the one counted twice.
 */
export const getHeldTwiceUsd = (
  earn: ReadonlyArray<EarnHolding>,
  borrow: ReadonlyArray<MarketPosition>
): BigNumber => {
  const deposits = earn.filter(({ yieldDto }) => givesPoolReceipt(yieldDto));
  // Pool collateral backs every debt in the pool, so positions share it.
  const poolSupplies = new Map(
    borrow
      .filter(({ market }) => market.type === "pool")
      .flatMap((position) =>
        position.balances.supply.map((supply) => [supply, position] as const)
      )
  );
  return sumExact(
    [...poolSupplies].map(([supply, position]) => {
      const depositedUsd = sumExact(
        deposits
          .filter(
            ({ yieldDto }) =>
              yieldDto.providerId === position.integration.providerId
          )
          .flatMap(({ balances }) => balances)
          .filter((balance) => isSuppliedBalance(balance, supply, position))
          .flatMap(({ amountUsd }) => (amountUsd ? [amountUsd] : []))
      );
      return depositedUsd.isLessThan(supply.balanceUsd)
        ? depositedUsd
        : supply.balanceUsd;
    })
  );
};
