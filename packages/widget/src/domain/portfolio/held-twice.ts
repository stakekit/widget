import type BigNumber from "bignumber.js";

import type { SupplyBalance } from "../borrow/borrow-account-snapshot.ts";
import type { UnmanagedBalance } from "../borrow/borrow-positions.ts";
import type { Integration } from "../borrow/integration.ts";
import type { MarketPosition } from "../borrow/market-position.ts";
import type { BorrowNetwork } from "../borrow/network.ts";
import type { EarnBalance } from "../earn/balance.ts";
import { sumExact } from "../finance/exact.ts";
import type { YieldId } from "../identity/identifiers.ts";
import { sameTokenContract } from "../token/token.ts";

type EarnHolding = Readonly<{
  balances: ReadonlyArray<EarnBalance>;
  yieldId: YieldId;
}>;

/** What a pool account supplies, and the pool's provider and network. */
type PoolSupply = Readonly<{
  integration: Integration;
  network: BorrowNetwork;
  supply: SupplyBalance;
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

const lendsIntoPoolOf = (yieldId: YieldId, { integration }: PoolSupply) => {
  const ending = poolYieldIdEndings[integration.providerId ?? ""];
  return ending !== undefined && yieldId.endsWith(ending);
};

/** A supply without a market the widget has is still what its pool holds. */
const poolSuppliesOf = (
  held: MarketPosition | UnmanagedBalance
): ReadonlyArray<PoolSupply> => {
  if ("_tag" in held) {
    const { integration, network } = held;
    return held.side === "supply"
      ? [{ integration, network, supply: held.balance }]
      : [];
  }
  const { balances, integration, market } = held;
  return market.type === "pool"
    ? balances.supply.map((supply) => ({
        integration,
        network: market.network,
        supply,
      }))
    : [];
};

/**
 * Whether an Earn balance is what a pool account reads as `supply`. A balance
 * with a share token is an allocator vault's, which supplies the pool itself.
 */
const isSuppliedBalance = (
  balance: EarnBalance,
  { network, supply }: PoolSupply
) =>
  balance.type === "active" &&
  balance.shareToken === undefined &&
  sameTokenContract(balance.token, {
    network,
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
  borrow: ReadonlyArray<MarketPosition | UnmanagedBalance>
): BigNumber => {
  // Pool collateral backs every debt in the pool, so positions share it.
  const poolSupplies = new Map(
    borrow
      .flatMap(poolSuppliesOf)
      .map((poolSupply) => [poolSupply.supply, poolSupply] as const)
  );
  return sumExact(
    [...poolSupplies.values()].map((poolSupply) => {
      const depositedUsd = sumExact(
        earn
          .filter(({ yieldId }) => lendsIntoPoolOf(yieldId, poolSupply))
          .flatMap(({ balances }) => balances)
          .filter((balance) => isSuppliedBalance(balance, poolSupply))
          .flatMap(({ amountUsd }) => (amountUsd ? [amountUsd] : []))
      );
      const { balanceUsd } = poolSupply.supply;
      return depositedUsd.isLessThan(balanceUsd) ? depositedUsd : balanceUsd;
    })
  );
};
