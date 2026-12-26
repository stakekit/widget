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
 * no position: it can be shown, not managed.
 */
export type UnmanagedBalance = {
  readonly _tag: "UnmanagedBalance";
  /** `unreadable` when the API lists the market but the widget can't read it. */
  readonly market: "closed" | "unreadable";
  readonly integration: Integration;
  readonly network: BorrowNetwork;
} & (
  | { readonly balance: DebtBalance; readonly side: "debt" }
  | { readonly balance: SupplyBalance; readonly side: "supply" }
);

export type BorrowPositions = {
  /** Balances no position in `items` holds. `totals` count them already. */
  readonly unmanagedBalances: ReadonlyArray<UnmanagedBalance>;
  readonly items: ReadonlyArray<MarketPosition>;
  readonly riskFor: (market: Market) => RiskPosition;
  readonly totals: BorrowAccountTotals;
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

export const deriveBorrowPositions = ({
  integrationAccountSnapshots,
  markets,
  unreadableMarketIds = [],
}: {
  readonly integrationAccountSnapshots: ReadonlyArray<IntegrationAccountSnapshot>;
  readonly markets: ReadonlyArray<Market>;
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
  const riskFor = (market: Market): RiskPosition => {
    if (market.type === "pool") {
      const poolRiskId = getPoolRiskId(market);
      const existing = poolRiskById.get(poolRiskId);
      if (existing) {
        return existing;
      }

      const risk = makeAccountRiskPosition({
        markets: poolMarketsByRiskId.get(poolRiskId) ?? [market],
        snapshot: accountSnapshotsByPoolRiskId.get(poolRiskId) ?? null,
      });
      poolRiskById.set(poolRiskId, risk);
      return risk;
    }

    const existing = isolatedRiskByMarketId.get(market.id);
    if (existing) {
      return existing;
    }

    const snapshot = accountSnapshotsByPoolRiskId.get(getPoolRiskId(market));
    const risk = makeMarketRiskPosition({
      debtBalance:
        snapshot?.debtBalances.find(
          (balance) => balance.marketId === market.id
        ) ?? null,
      market,
      supplyBalances:
        snapshot?.supplyBalances.filter(
          (balance) => balance.marketId === market.id
        ) ?? [],
    });
    isolatedRiskByMarketId.set(market.id, risk);
    return risk;
  };
  const positionsByMarketId = new Map<MarketId, MarketPosition>();
  const unmanagedBalances: UnmanagedBalance[] = [];

  for (const { accountSnapshot, integration } of integrationAccountSnapshots) {
    const debtBalances = accountSnapshot.debtBalances;
    const unmanaged = {
      _tag: "UnmanagedBalance",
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
          risk: riskFor(market),
          supplyBalances: positionSupplyBalances,
          supplyPendingActions: positionSupplyBalances.flatMap(
            (balance) => balance.pendingActions
          ),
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
          risk: riskFor(market),
          supplyBalances: [supplyBalance],
          supplyPendingActions: supplyBalance.pendingActions,
        })
      );
    }
  }

  return {
    unmanagedBalances,
    items: [...positionsByMarketId.values()],
    riskFor,
    totals: deriveBorrowAccountTotals(
      integrationAccountSnapshots.map(({ accountSnapshot }) => accountSnapshot)
    ),
  };
};

export const emptyBorrowPositions: BorrowPositions = {
  unmanagedBalances: [],
  items: [],
  riskFor: (market) =>
    market.type === "pool"
      ? makeAccountRiskPosition({ markets: [market], snapshot: null })
      : makeMarketRiskPosition({
          debtBalance: null,
          market,
          supplyBalances: [],
        }),
  totals: deriveBorrowAccountTotals([]),
};
