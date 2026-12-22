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
 * How the IDs of the Yields that lend into a Borrow provider's pool end. The
 * APIs name the two providers apart (`spark`, `sparklend`), and one provider
 * can have other pools: an Aave v4 ID ends in its hub and spoke.
 */
const poolYieldIdEndings: Readonly<Partial<Record<string, string>>> = {
  aave: "-aave-v3-lending",
  sparklend: "-sparklend",
};

const lendsIntoPoolOf = (
  { id }: EarnYieldWithProvider,
  { integration }: MarketPosition
) => {
  const ending = poolYieldIdEndings[integration.providerId ?? ""];
  return ending !== undefined && id.endsWith(ending);
};

/**
 * Whether an Earn balance is what a pool account reads as `supply`. A balance
 * with a share token is an allocator vault's, which supplies the pool itself.
 */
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
 * name no common pool, so the two match on the Yield's ID, network and token;
 * one that may be another holding is left out. The two are read apart, so the
 * lower value is the one counted twice.
 */
export const getHeldTwiceUsd = (
  earn: ReadonlyArray<EarnHolding>,
  borrow: ReadonlyArray<MarketPosition>
): BigNumber => {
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
        earn
          .filter(({ yieldDto }) => lendsIntoPoolOf(yieldDto, position))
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
