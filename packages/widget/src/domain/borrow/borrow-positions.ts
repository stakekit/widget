import type BigNumber from "bignumber.js";
import { Schema } from "effect";

import { sumExact } from "../finance/exact.ts";
import type {
  BorrowAccountSnapshot,
  DebtBalance,
  SupplyBalance,
} from "./borrow-account-snapshot.ts";
import { IntegrationId, type MarketId, type TokenAddress } from "./ids.ts";
import type { Integration } from "./integration.ts";
import { type MarketPosition, makeMarketPosition } from "./market-position.ts";
import type { Market } from "./market.ts";
import { BorrowNetwork } from "./network.ts";
import {
  makeAccountRiskPosition,
  makeMarketRiskPosition,
  type RiskPosition,
} from "./risk-position.ts";

/** An owner's account in one integration: as read now, or as last read. */
type IntegrationAccountSnapshot = {
  readonly accountSnapshot: BorrowAccountSnapshot;
  readonly integration: Integration;
};

const PoolRiskId = Schema.TemplateLiteral([
  BorrowNetwork,
  Schema.Literal(":"),
  IntegrationId,
]).pipe(Schema.brand("BorrowPoolRiskId"));
type PoolRiskId = typeof PoolRiskId.Type;

const decodePoolRiskId = Schema.decodeSync(PoolRiskId);

/**
 * Portfolio-wide borrow totals summed per account snapshot, so pool collateral
 * shared by several debt positions is counted once.
 */
type BorrowAccountTotals = {
  readonly totalBorrowedUsd: BigNumber;
  readonly totalSuppliedUsd: BigNumber;
};

/**
 * A balance whose market the widget doesn't have. Without the market it has
 * no position and no limits to check an amount against, so one in a closed
 * market can only be repaid or withdrawn whole.
 */
export type UnmanagedBalance = {
  readonly _tag: "UnmanagedBalance";
  /** `unreadable` when the API lists the market but the widget can't read it. */
  readonly market: "closed" | "unreadable";
  readonly integration: Integration;
  readonly network: BorrowNetwork;
  /** False when the balance is as last read. */
  readonly upToDate: boolean;
} & (
  | { readonly balance: DebtBalance; readonly side: "debt" }
  | {
      readonly balance: SupplyBalance;
      /**
       * It may be needed behind a debt: without its market, how much of it
       * the protocol would let go isn't known.
       */
      readonly backsDebt: boolean;
      readonly side: "supply";
    }
);

type NamedIntegration = {
  readonly id: IntegrationId;
  /** Null for one the API lists but the widget can't read. */
  readonly name: string | null;
};

/** An integration whose last read failed (Portfolio Completeness). */
type UncheckedIntegration = NamedIntegration & {
  /**
   * Whether the account as last read stands in for it. Without one, what the
   * owner holds there is unknown, and `totals` leave it out.
   */
  readonly kept: boolean;
};

export type BorrowPositions = {
  /** Balances no position in `items` holds. `totals` count them already. */
  readonly unmanagedBalances: ReadonlyArray<UnmanagedBalance>;
  readonly items: ReadonlyArray<MarketPosition>;
  /** Null while the market's integration was never read: unknown, not empty. */
  readonly riskFor: (market: Market) => RiskPosition | null;
  readonly totals: BorrowAccountTotals;
  readonly unchecked: ReadonlyArray<UncheckedIntegration>;
  /**
   * The markets a missing position says nothing of: `riskFor` knows nothing of
   * them, or the widget can't read them.
   */
  readonly unknownMarketIds: ReadonlySet<MarketId>;
};

const deriveBorrowAccountTotals = (
  accountSnapshots: ReadonlyArray<BorrowAccountSnapshot>
): BorrowAccountTotals => ({
  totalBorrowedUsd: sumExact(
    accountSnapshots.map((snapshot) => snapshot.totalBorrowedUsd)
  ),
  totalSuppliedUsd: sumExact(
    accountSnapshots.map((snapshot) => snapshot.totalSuppliedUsd)
  ),
});

const getPoolRiskId = ({
  integrationId,
  network,
}: Pick<Market, "integrationId" | "network">): PoolRiskId =>
  decodePoolRiskId(`${network}:${integrationId}`);

/**
 * Whether a supply backs any of the account's debts. Collateral in a pool
 * backs every debt there; an isolated market's, which carries its own risk,
 * only that market's.
 */
const backsDebt = (
  supply: SupplyBalance,
  debts: ReadonlyArray<DebtBalance>
): boolean =>
  supply.isCollateral &&
  debts.some(
    (debt) =>
      supply.positionState === undefined || debt.marketId === supply.marketId
  );

export const deriveBorrowPositions = ({
  integrationAccountSnapshots,
  markets,
  uncheckedIntegrations = [],
  unreadableMarketIds = [],
}: {
  readonly integrationAccountSnapshots: ReadonlyArray<IntegrationAccountSnapshot>;
  readonly markets: ReadonlyArray<Market>;
  /** Integrations whose last read failed; a snapshot of one is as last read. */
  readonly uncheckedIntegrations?: ReadonlyArray<NamedIntegration>;
  /** Markets the API lists but the widget can't read. */
  readonly unreadableMarketIds?: ReadonlyArray<MarketId>;
}): BorrowPositions => {
  const marketsById = new Map(markets.map((market) => [market.id, market]));
  const marketStateOf = (marketId: MarketId) =>
    unreadableMarketIds.includes(marketId) ? "unreadable" : "closed";
  const accountSnapshotsByPoolRiskId = new Map<
    PoolRiskId,
    BorrowAccountSnapshot
  >(
    integrationAccountSnapshots.map(({ accountSnapshot }) => [
      getPoolRiskId(accountSnapshot),
      accountSnapshot,
    ])
  );
  const accountSnapshotOf = (market: Market) =>
    accountSnapshotsByPoolRiskId.get(getPoolRiskId(market));
  const poolMarketsByRiskId = new Map<PoolRiskId, Market[]>();
  for (const market of markets) {
    if (market.type !== "pool") {
      continue;
    }

    const poolRiskId = getPoolRiskId(market);
    poolMarketsByRiskId.set(poolRiskId, [
      ...(poolMarketsByRiskId.get(poolRiskId) ?? []),
      market,
    ]);
  }
  const poolRiskById = new Map<PoolRiskId, RiskPosition>();
  const isolatedRiskByMarketId = new Map<MarketId, RiskPosition>();
  const uncheckedIds = new Set(uncheckedIntegrations.map(({ id }) => id));
  const riskIn = (
    snapshot: BorrowAccountSnapshot,
    market: Market
  ): RiskPosition => {
    const upToDate = !uncheckedIds.has(market.integrationId);
    if (market.type === "pool") {
      const poolRiskId = getPoolRiskId(market);
      const existing = poolRiskById.get(poolRiskId);
      if (existing) {
        return existing;
      }

      const risk = makeAccountRiskPosition({
        markets: poolMarketsByRiskId.get(poolRiskId) ?? [market],
        snapshot,
        upToDate,
      });
      poolRiskById.set(poolRiskId, risk);
      return risk;
    }

    const existing = isolatedRiskByMarketId.get(market.id);
    if (existing) {
      return existing;
    }

    const risk = makeMarketRiskPosition({
      debtBalance:
        snapshot.debtBalances.find(
          (balance) => balance.marketId === market.id
        ) ?? null,
      market,
      supplyBalances: snapshot.supplyBalances.filter(
        (balance) => balance.marketId === market.id
      ),
      upToDate,
    });
    isolatedRiskByMarketId.set(market.id, risk);
    return risk;
  };
  const positionsByMarketId = new Map<MarketId, MarketPosition>();
  const unmanagedBalances: UnmanagedBalance[] = [];

  for (const { accountSnapshot, integration } of integrationAccountSnapshots) {
    const debtBalances = accountSnapshot.debtBalances;
    const upToDate = !uncheckedIds.has(integration.id);
    const unmanaged = {
      _tag: "UnmanagedBalance",
      upToDate,
      integration,
      network: accountSnapshot.network,
    } as const;
    const supplyBalances = accountSnapshot.supplyBalances;
    // The API keys every Aave balance by its own reserve, and every enabled
    // collateral backs every debt in the pool, so pool collateral is matched
    // by the collateral flag instead of by market.
    const poolCollateralBalances = supplyBalances.filter(
      (balance) => balance.isCollateral
    );
    const poolAccountMetricsFor = (market: Market) =>
      market.type === "pool"
        ? {
            netApy: accountSnapshot.netApy,
            netWorthUsd: accountSnapshot.netWorthUsd,
          }
        : null;
    const supplyBalancesByMarketId = new Map<
      MarketId,
      Map<TokenAddress, SupplyBalance>
    >();
    for (const supplyBalance of supplyBalances) {
      const balancesByTokenAddress =
        supplyBalancesByMarketId.get(supplyBalance.marketId) ?? new Map();
      balancesByTokenAddress.set(supplyBalance.tokenAddress, supplyBalance);
      supplyBalancesByMarketId.set(
        supplyBalance.marketId,
        balancesByTokenAddress
      );
    }
    const isolatedCollateralBalancesFor = (market: Market) =>
      market.collateralTokens.flatMap((collateralToken) => {
        const supplyBalance = collateralToken.token.address
          ? supplyBalancesByMarketId
              .get(market.id)
              ?.get(collateralToken.token.address)
          : undefined;

        return supplyBalance ? [supplyBalance] : [];
      });
    const supplyBalancesAddedToDebtPositions = new Set<SupplyBalance>();

    for (const debtBalance of debtBalances) {
      const market = marketsById.get(debtBalance.marketId);
      if (!market) {
        unmanagedBalances.push({
          ...unmanaged,
          balance: debtBalance,
          market: marketStateOf(debtBalance.marketId),
          side: "debt",
        });
        continue;
      }

      const positionSupplyBalances =
        market.type === "pool"
          ? poolCollateralBalances
          : isolatedCollateralBalancesFor(market);
      for (const supplyBalance of positionSupplyBalances) {
        supplyBalancesAddedToDebtPositions.add(supplyBalance);
      }

      positionsByMarketId.set(
        debtBalance.marketId,
        makeMarketPosition({
          debtBalance,
          debtPendingActions: debtBalance.pendingActions,
          integration,
          market,
          poolAccountMetrics: poolAccountMetricsFor(market),
          risk: riskIn(accountSnapshot, market),
          supplyBalances: positionSupplyBalances,
          supplyPendingActions: positionSupplyBalances.flatMap(
            (balance) => balance.pendingActions
          ),
          upToDate,
        })
      );
    }

    for (const supplyBalance of supplyBalances) {
      if (supplyBalancesAddedToDebtPositions.has(supplyBalance)) {
        continue;
      }

      const market = marketsById.get(supplyBalance.marketId);
      if (!market) {
        unmanagedBalances.push({
          ...unmanaged,
          backsDebt: backsDebt(supplyBalance, debtBalances),
          balance: supplyBalance,
          market: marketStateOf(supplyBalance.marketId),
          side: "supply",
        });
        continue;
      }

      const existingPosition = positionsByMarketId.get(supplyBalance.marketId);
      if (existingPosition) {
        positionsByMarketId.set(
          supplyBalance.marketId,
          makeMarketPosition({
            debtBalance: existingPosition.balances.debt,
            debtPendingActions: existingPosition.actions.debt,
            integration: existingPosition.integration,
            market: existingPosition.market,
            poolAccountMetrics: poolAccountMetricsFor(existingPosition.market),
            risk: existingPosition.risk,
            supplyBalances: [
              ...existingPosition.balances.supply,
              supplyBalance,
            ],
            supplyPendingActions: [
              ...existingPosition.actions.supply,
              ...supplyBalance.pendingActions,
            ],
            upToDate,
          })
        );
        continue;
      }

      positionsByMarketId.set(
        supplyBalance.marketId,
        makeMarketPosition({
          debtBalance: null,
          debtPendingActions: [],
          integration,
          market,
          poolAccountMetrics: poolAccountMetricsFor(market),
          risk: riskIn(accountSnapshot, market),
          supplyBalances: [supplyBalance],
          supplyPendingActions: supplyBalance.pendingActions,
          upToDate,
        })
      );
    }
  }

  return {
    unmanagedBalances,
    items: [...positionsByMarketId.values()],
    riskFor: (market) => {
      const snapshot = accountSnapshotOf(market);
      return snapshot === undefined ? null : riskIn(snapshot, market);
    },
    totals: deriveBorrowAccountTotals(
      integrationAccountSnapshots.map(({ accountSnapshot }) => accountSnapshot)
    ),
    unchecked: uncheckedIntegrations.map(({ id, name }) => ({
      id,
      name,
      kept: integrationAccountSnapshots.some(
        ({ integration }) => integration.id === id
      ),
    })),
    unknownMarketIds: new Set([
      ...unreadableMarketIds,
      ...markets.flatMap((market) =>
        accountSnapshotOf(market) === undefined ? [market.id] : []
      ),
    ]),
  };
};

/** The positions of an owner known to hold nothing. */
export const emptyBorrowPositions: BorrowPositions = {
  unmanagedBalances: [],
  items: [],
  riskFor: (market) =>
    market.type === "pool"
      ? makeAccountRiskPosition({
          markets: [market],
          snapshot: null,
          upToDate: true,
        })
      : makeMarketRiskPosition({
          debtBalance: null,
          market,
          supplyBalances: [],
          upToDate: true,
        }),
  totals: deriveBorrowAccountTotals([]),
  unchecked: [],
  unknownMarketIds: new Set(),
};
