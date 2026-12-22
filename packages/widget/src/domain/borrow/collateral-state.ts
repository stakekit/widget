import type BigNumber from "bignumber.js";

import { exactDecimal, exactZero, sumExact } from "../finance/exact.ts";
import type {
  BorrowAccountSnapshot,
  DebtBalance,
  SupplyBalance,
} from "./borrow-account-snapshot.ts";
import { decodeTokenId, type MarketId, type TokenId } from "./ids.ts";
import type { Market } from "./market.ts";

/** What a market says a token is worth as collateral. */
export type CollateralDefinition = {
  /** False when two markets of one pool describe the token differently. */
  readonly consistent: boolean;
  readonly liquidationThreshold: BigNumber;
  readonly maxLtv: BigNumber;
  readonly priceUsd: BigNumber;
};

export type CollateralDefinitions = ReadonlyMap<TokenId, CollateralDefinition>;

export const getCollateralDefinitions = (
  markets: ReadonlyArray<Market>
): CollateralDefinitions => {
  const definitions = new Map<TokenId, CollateralDefinition>();

  for (const market of markets) {
    for (const {
      liquidationThreshold,
      maxLtv,
      priceUsd,
      token,
    } of market.collateralTokens) {
      const tokenId = decodeTokenId(token);
      const first = definitions.get(tokenId);
      if (!first) {
        definitions.set(tokenId, {
          consistent: true,
          liquidationThreshold,
          maxLtv,
          priceUsd,
        });
      } else if (
        first.consistent &&
        !(
          first.liquidationThreshold.eq(liquidationThreshold) &&
          first.maxLtv.eq(maxLtv) &&
          first.priceUsd.eq(priceUsd)
        )
      ) {
        definitions.set(tokenId, { ...first, consistent: false });
      }
    }
  }

  return definitions;
};

/** A supplied token of a position, and whether it backs the debt. */
export type Holding = {
  readonly amount: BigNumber;
  /** Null when the API describes no such collateral, as for a frozen reserve. */
  readonly definition: CollateralDefinition | null;
  readonly enabled: boolean;
  readonly tokenId: TokenId;
  /** Null without any price. */
  readonly valueUsd: BigNumber | null;
};

const getValueUsd = (
  { balance, balanceUsd }: SupplyBalance,
  definition: CollateralDefinition | null
) => {
  // The API rounds balanceUsd to cents, so dust reads "0.00"; value it at
  // the catalog price instead of treating it as unpriced.
  if (balanceUsd.gt(0)) return balanceUsd;
  return definition?.priceUsd.gt(0)
    ? balance.multipliedBy(definition.priceUsd)
    : null;
};

export const getHoldings = ({
  definitions,
  supplyBalances,
}: {
  readonly definitions: CollateralDefinitions;
  readonly supplyBalances: ReadonlyArray<SupplyBalance>;
}): ReadonlyArray<Holding> =>
  supplyBalances
    .filter(({ balance }) => balance.gt(0))
    .map((supplyBalance) => {
      const tokenId = decodeTokenId({
        address: supplyBalance.tokenAddress,
        symbol: supplyBalance.tokenSymbol,
      });
      const definition = definitions.get(tokenId) ?? null;
      return {
        amount: supplyBalance.balance,
        definition,
        enabled: supplyBalance.isCollateral,
        tokenId,
        valueUsd: getValueUsd(supplyBalance, definition),
      };
    });

/** The API rounds each balance to the cent, and cuts account totals to it. */
const CENT = exactDecimal("0.01");
const HALF_CENT = exactDecimal("0.005");
/** Account limits have four decimals, the last one cut. */
export const LIMIT_STEP = exactDecimal("0.0001");
/** Balances and the account total read prices up to 30 seconds apart. */
const PRICE_DRIFT = exactDecimal("0.01");

/** Whether the collateral the API describes and prices is all there is. */
export const holdingsMakeTotal = (
  collateralUsd: BigNumber,
  holdings: ReadonlyArray<Holding>
): boolean => {
  const enabled = holdings.filter((holding) => holding.enabled);
  const values = enabled.flatMap(({ definition, valueUsd }) =>
    definition && valueUsd ? [valueUsd] : []
  );
  if (values.length !== enabled.length) return false;

  const tolerance = CENT.multipliedBy(values.length + 1).plus(
    collateralUsd.multipliedBy(PRICE_DRIFT)
  );
  return sumExact(values).minus(collateralUsd).abs().lte(tolerance);
};

/**
 * Whether the account's limits are what its collateral's own limits add up
 * to, so a change to one collateral moves them by exactly its share. They
 * are not in e-mode, or when the API leaves a held collateral undescribed.
 * Without collateral the API sends no limits, so e-mode wouldn't show.
 */
export const limitsMatchHoldings = ({
  collateralUsd,
  holdings,
  liquidationThreshold,
  maxLtv,
}: {
  readonly collateralUsd: BigNumber;
  readonly holdings: ReadonlyArray<Holding>;
  readonly liquidationThreshold: BigNumber;
  readonly maxLtv: BigNumber;
}): boolean => {
  const enabled = holdings.filter((holding) => holding.enabled);
  const known = enabled.flatMap(({ definition, valueUsd }) =>
    definition?.consistent && valueUsd ? [{ definition, valueUsd }] : []
  );
  if (
    known.length !== enabled.length ||
    !holdingsMakeTotal(collateralUsd, holdings)
  ) {
    return false;
  }
  const totalUsd = sumExact(known.map(({ valueUsd }) => valueUsd));
  if (totalUsd.isZero()) return false;

  const matches = (
    limit: BigNumber,
    of: (definition: CollateralDefinition) => BigNumber
  ) => {
    const blended = sumExact(
      known.map(({ definition, valueUsd }) =>
        valueUsd.multipliedBy(of(definition))
      )
    ).dividedBy(totalUsd);
    // Half a cent on one balance shifts the blend by its distance from it.
    const rounding = sumExact(
      known.map(({ definition }) => of(definition).minus(blended).abs())
    )
      .multipliedBy(HALF_CENT)
      .dividedBy(totalUsd);
    return blended.minus(limit).abs().lte(rounding.plus(LIMIT_STEP));
  };

  return (
    matches(
      liquidationThreshold,
      (definition) => definition.liquidationThreshold
    ) && matches(maxLtv, (definition) => definition.maxLtv)
  );
};

/**
 * Debt valued in USD. Like collateral, dust debt reads "0.00" from the API
 * (interest left after a partial repayment); value it at the loan-token price
 * so the protocol's remaining debt still bounds withdrawals.
 */
export const getDebtUsd = ({
  debtBalance,
  loanTokenPriceUsd,
}: {
  readonly debtBalance: DebtBalance;
  readonly loanTokenPriceUsd: BigNumber;
}): BigNumber =>
  debtBalance.balanceUsd.isGreaterThan(0)
    ? debtBalance.balanceUsd
    : debtBalance.balance.multipliedBy(loanTokenPriceUsd);

/**
 * The account total covers the debt the API could price to the cent; dust it
 * rounded to "0.00" is added at the loan-token price. Sub-cent dust the total
 * already absorbed may count twice, which only errs toward more debt.
 */
export const getAccountDebtUsd = ({
  loanPrices,
  snapshot,
}: {
  readonly loanPrices: ReadonlyMap<MarketId, BigNumber>;
  readonly snapshot: BorrowAccountSnapshot | null;
}): BigNumber => {
  if (!snapshot) return exactZero();

  const dustUsd = sumExact(
    snapshot.debtBalances
      .filter((debtBalance) => !debtBalance.balanceUsd.isGreaterThan(0))
      .map((debtBalance) =>
        getDebtUsd({
          debtBalance,
          loanTokenPriceUsd:
            loanPrices.get(debtBalance.marketId) ?? exactZero(),
        })
      )
  );

  return snapshot.totalBorrowedUsd.plus(dustUsd);
};

/**
 * An account's debt and the liquidation capacity behind it, which its exact
 * health factor ties together. Only one of them can come from the API's
 * rounded figures, the other follows from it: a debt of about a cent is far
 * coarser than the capacity, a large one far finer.
 */
export const debtAndCapacityOf = ({
  collateralUsd,
  debtUsd,
  healthFactor,
  liquidationThreshold,
}: {
  readonly collateralUsd: BigNumber;
  readonly debtUsd: BigNumber;
  readonly healthFactor: BigNumber | null;
  readonly liquidationThreshold: BigNumber;
}) => {
  const capacity = collateralUsd.multipliedBy(liquidationThreshold);
  // A health factor means a debt, even when the API's total cuts it to nothing.
  if (!healthFactor) return { capacity, debt: debtUsd };

  const capacityError = CENT.dividedBy(collateralUsd).plus(
    LIMIT_STEP.dividedBy(liquidationThreshold)
  );
  return capacity.gt(0) &&
    healthFactor.gt(0) &&
    CENT.dividedBy(debtUsd).gt(capacityError)
    ? { capacity, debt: capacity.dividedBy(healthFactor) }
    : { capacity: healthFactor.multipliedBy(debtUsd), debt: debtUsd };
};
