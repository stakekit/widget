import BigNumber from "bignumber.js";

import { exactDecimal, exactZero, sumExact } from "../finance/exact.ts";
import type {
  BorrowAccountSnapshot,
  DebtBalance,
  SupplyBalance,
} from "./borrow-account-snapshot.ts";
import {
  type CollateralDefinition,
  type CollateralDefinitions,
  debtAndCapacityOf,
  getAccountDebtUsd,
  getCollateralDefinitions,
  getDebtUsd,
  getHoldings,
  type Holding,
  holdingsMakeTotal,
  LIMIT_STEP,
  limitsMatchHoldings,
} from "./collateral-state.ts";
import type { MarketId, TokenId } from "./ids.ts";
import { deriveMarketRiskLimits } from "./market-risk.ts";
import type { Market } from "./market.ts";
import { classifyRiskBand } from "./risk-band.ts";
import type { RiskGateVerdict } from "./risk-gate.ts";

type DebtChange = {
  readonly amount: BigNumber;
  readonly marketId: MarketId;
  readonly type: "borrow" | "repay";
};
type CollateralChange =
  | {
      readonly amount: BigNumber;
      readonly tokenId: TokenId;
      readonly type: "supply" | "withdraw";
    }
  | {
      readonly tokenId: TokenId;
      readonly type: "disableCollateral" | "enableCollateral";
    };
type RiskChange = CollateralChange | DebtChange;

export type RiskFigures = {
  /** Null without debt. */
  readonly healthFactor: BigNumber | null;
  /** The limits are null without collateral. */
  readonly liquidationThreshold: BigNumber | null;
  readonly ltv: BigNumber;
  readonly maxLtv: BigNumber | null;
};

/** What a proposed change leaves, and the Risk Gate's verdict on it. */
export type RiskProposal = {
  /** Null when Risk Unavailable. */
  readonly figures: RiskFigures | null;
  /** The figures rest on display prices, with no protocol figure behind them. */
  readonly isEstimate: boolean;
  /** A total is null when it can't be projected. */
  readonly totals: {
    readonly collateralUsd: BigNumber | null;
    readonly debtUsd: BigNumber | null;
  };
  readonly verdict: RiskGateVerdict;
};

export type RiskPosition = {
  /** The API's own figures; null when it sends none for a debt. */
  readonly current: RiskFigures | null;
  readonly propose: (changes: ReadonlyArray<RiskChange>) => RiskProposal;
  readonly totals: {
    readonly collateralUsd: BigNumber;
    readonly debtUsd: BigNumber;
  };
};

/**
 * A position valued in one unit: USD at display prices, or the loan token at
 * the protocol's own.
 */
type Valuation = {
  readonly borrowCapacity: BigNumber;
  readonly collateral: BigNumber;
  readonly debt: BigNumber;
  readonly liquidationCapacity: BigNumber;
};

type Projection = {
  readonly after: Valuation;
  readonly before: Valuation;
  readonly isEstimate: boolean;
  /**
   * How many times a limit a debt must pass before the protocol surely
   * rejects it (ADR 0012).
   */
  readonly margin: BigNumber;
  readonly pricing: "display" | "oracle";
  /** Whether everything behind the figures is known well enough to block on. */
  readonly sure: boolean;
  readonly totals: RiskProposal["totals"];
};

/** Display prices can differ from the protocol's oracle. */
const DISPLAY_MARGIN = exactDecimal("1.05");
/** An oracle-anchored figure is rounded and up to a minute old. */
const ORACLE_MARGIN = exactDecimal("1.001");

const allow: RiskGateVerdict = { _tag: "Allow" };

const figuresOf = ({
  borrowCapacity,
  collateral,
  debt,
  liquidationCapacity,
}: Valuation): RiskFigures => {
  const hasCollateral = collateral.gt(0);
  const uncoveredLtv = debt.gt(0) ? exactDecimal(1) : exactZero();
  return {
    healthFactor: debt.gt(0) ? liquidationCapacity.dividedBy(debt) : null,
    liquidationThreshold: hasCollateral
      ? liquidationCapacity.dividedBy(collateral)
      : null,
    ltv: hasCollateral ? debt.dividedBy(collateral) : uncoveredLtv,
    maxLtv: hasCollateral ? borrowCapacity.dividedBy(collateral) : null,
  };
};

/**
 * The Risk Gate: the single allow, warn, or block decision for a projected
 * change. It judges only changes that add risk, and blocks only those it is
 * sure the protocol rejects. The health factor bounds every such change; max
 * LTV bounds only added debt, as protocols don't check it on a withdrawal.
 * An account as last read can have changed since, so nothing about it is sure.
 */
const judge = (
  { after, before, margin, pricing, sure: known }: Projection,
  upToDate: boolean
) => {
  const sure = known && upToDate;
  const { borrowCapacity, collateral, debt, liquidationCapacity } = after;
  const addsDebt = debt.gt(before.debt);
  const addsRisk =
    addsDebt ||
    liquidationCapacity.lt(before.liquidationCapacity) ||
    borrowCapacity.lt(before.borrowCapacity);
  if (!addsRisk) return allow;

  const surelyPast = (capacity: BigNumber) =>
    sure && capacity.multipliedBy(margin).lt(debt);
  if (surelyPast(liquidationCapacity)) {
    return { _tag: "Block", reason: "healthFactor" } as const;
  }
  const uncovered = pricing === "display" && sure && debt.gte(collateral);
  if (addsDebt && (surelyPast(borrowCapacity) || uncovered)) {
    return { _tag: "Block", reason: "ltv" } as const;
  }

  return debt.gt(liquidationCapacity) || debt.gt(borrowCapacity)
    ? ({ _tag: "Warn", warnings: ["RiskCapacityExceeded"] } as const)
    : allow;
};

/** Without a projection, the kind of change alone says whether it adds risk. */
const judgeUnavailable = (
  current: RiskFigures | null,
  changes: ReadonlyArray<RiskChange>
): RiskGateVerdict => {
  const addsRisk = changes.some(
    ({ type }) =>
      type === "borrow" || type === "withdraw" || type === "disableCollateral"
  );
  const band = current && classifyRiskBand(current);
  return addsRisk && (band === "caution" || band === "danger")
    ? { _tag: "Warn", warnings: ["RiskUnavailable"] }
    : allow;
};

const makeRiskPosition = ({
  current,
  project,
  totals,
  upToDate,
}: Pick<RiskPosition, "current" | "totals"> & {
  /** False when the account is as last read. */
  readonly upToDate: boolean;
  /** Null when the inputs can't value the changes. */
  readonly project: (changes: ReadonlyArray<RiskChange>) => Projection | null;
}): RiskPosition => ({
  current,
  propose: (requested) => {
    const changes = requested.filter(
      (change) => !("amount" in change) || change.amount.gt(0)
    );
    // Nothing changes, so the API's figures are the answer, not a
    // recomputation from its rounded balances.
    if (changes.length === 0) {
      return { figures: current, isEstimate: false, totals, verdict: allow };
    }
    const projection = project(changes);
    return projection === null
      ? {
          figures: null,
          isEstimate: false,
          totals: { collateralUsd: null, debtUsd: null },
          verdict: judgeUnavailable(current, changes),
        }
      : {
          figures: figuresOf(projection.after),
          isEstimate: projection.isEstimate,
          totals: projection.totals,
          verdict: judge(projection, upToDate),
        };
  },
  totals,
});

const isDebtChange = (change: RiskChange): change is DebtChange =>
  change.type === "borrow" || change.type === "repay";

const isCollateralChange = (change: RiskChange): change is CollateralChange =>
  !isDebtChange(change);

/** The reported total once `debt` is left, clear of its rounding when none is. */
const totalDebtAfter = (
  reportedUsd: BigNumber,
  debt: BigNumber,
  changeUsd: BigNumber
) =>
  debt.isZero()
    ? exactZero()
    : BigNumber.maximum(reportedUsd.plus(changeUsd), 0);

/** What a pooled account owes in one market. */
type ReserveDebt = {
  readonly amount: BigNumber;
  readonly marketId: MarketId;
  /** Null without any price. */
  readonly valueUsd: BigNumber | null;
};

/**
 * What a pooled account owes after its debt changes; null when it can't be
 * valued. A repayment takes its share out of what that market is owed: at the
 * catalog's price, rounded to the cent, repaying everything would leave some.
 */
const pooledDebtAfter = ({
  changes,
  debtUsd,
  loanPrices,
  reserveDebts,
}: {
  readonly changes: ReadonlyArray<DebtChange>;
  readonly debtUsd: BigNumber;
  readonly loanPrices: ReadonlyMap<MarketId, BigNumber>;
  readonly reserveDebts: ReadonlyArray<ReserveDebt>;
}): BigNumber | null => {
  const amountIn = (marketId: MarketId, type: DebtChange["type"]) =>
    sumExact(
      changes
        .filter(
          (change) => change.marketId === marketId && change.type === type
        )
        .map(({ amount }) => amount)
    );
  const remaining = reserveDebts.map((reserve) => {
    const repaid = amountIn(reserve.marketId, "repay").dividedBy(
      reserve.amount
    );
    return {
      ...reserve,
      share: BigNumber.maximum(repaid.negated().plus(1), 0),
    };
  });
  const existingAfter = () => {
    if (remaining.every(({ share }) => share.eq(1))) return debtUsd;
    if (remaining.every(({ share }) => share.isZero())) return exactZero();
    if (remaining.some(({ valueUsd }) => valueUsd === null)) return null;
    const valueOf = ({ valueUsd }: ReserveDebt) => valueUsd ?? exactZero();
    return debtUsd
      .multipliedBy(
        sumExact(
          remaining.map((reserve) =>
            valueOf(reserve).multipliedBy(reserve.share)
          )
        )
      )
      .dividedBy(sumExact(remaining.map(valueOf)));
  };
  const existing = existingAfter();
  const borrows = changes.filter(({ type }) => type === "borrow");
  if (borrows.some(({ marketId }) => !loanPrices.get(marketId)?.gt(0))) {
    return null;
  }
  return (
    existing &&
    borrows.reduce(
      (owed, { amount, marketId }) =>
        owed.plus(amount.multipliedBy(loanPrices.get(marketId) ?? 0)),
      existing
    )
  );
};

/** What a change does to one collateral. */
type CollateralMove = {
  readonly definition: CollateralDefinition;
  readonly holding: Holding | null;
  readonly joinsUsd: BigNumber;
  /** The part of the holding that leaves, from 0 to 1. */
  readonly leaves: BigNumber;
};

/** Undefined when nothing that backs the debt moves, null when it can't be valued. */
const collateralMoveOf = (
  change: CollateralChange,
  definitions: CollateralDefinitions,
  holdings: ReadonlyArray<Holding>
): CollateralMove | null | undefined => {
  const holding =
    holdings.find(({ tokenId }) => tokenId === change.tokenId) ?? null;
  const joining =
    change.type === "supply" || change.type === "enableCollateral";
  // A supply joins a new holding or an enabled one; one the user switched off
  // stays off. A withdrawal or a switch off moves only enabled collateral.
  const moves =
    change.type === "enableCollateral"
      ? holding?.enabled === false
      : (holding?.enabled ?? change.type === "supply");
  if (!moves) return undefined;

  const definition = definitions.get(change.tokenId);
  if (!definition) return null;
  if (!joining) {
    if (!holding) return null;
    const leaves =
      change.type === "withdraw"
        ? BigNumber.minimum(change.amount.dividedBy(holding.amount), 1)
        : exactDecimal(1);
    return { definition, holding, joinsUsd: exactZero(), leaves };
  }

  const suppliedUsd =
    change.type === "supply" && definition.priceUsd.gt(0)
      ? change.amount.multipliedBy(definition.priceUsd)
      : null;
  const joinsUsd =
    change.type === "enableCollateral"
      ? (holding?.valueUsd ?? null)
      : suppliedUsd;
  return joinsUsd && { definition, holding, joinsUsd, leaves: exactZero() };
};

/** A position's figures at display prices, in USD. */
type DisplayAccount = {
  readonly collateralUsd: BigNumber;
  readonly debtUsd: BigNumber;
  readonly healthFactor: BigNumber | null;
  readonly liquidationThreshold: BigNumber;
  readonly maxLtv: BigNumber;
};

/**
 * Whether a projection leaves limits above the account's and every token's:
 * what left was worth more than its own limits say, so the rest is worth less.
 */
const exceedsAnyLimit = ({
  account,
  after,
  enabled,
  moves,
}: {
  readonly account: DisplayAccount;
  readonly after: Valuation;
  readonly enabled: ReadonlyArray<Holding>;
  readonly moves: ReadonlyArray<CollateralMove>;
}) => {
  const definitions = [...enabled, ...moves].flatMap(({ definition }) =>
    definition ? [definition] : []
  );
  const exceeds = (
    capacity: BigNumber,
    limitOf: (limits: CollateralDefinition | DisplayAccount) => BigNumber
  ) =>
    capacity.gt(
      BigNumber.max(limitOf(account), ...definitions.map(limitOf))
        .plus(LIMIT_STEP)
        .multipliedBy(after.collateral)
    );
  return (
    exceeds(
      after.liquidationCapacity,
      ({ liquidationThreshold }) => liquidationThreshold
    ) || exceeds(after.borrowCapacity, ({ maxLtv }) => maxLtv)
  );
};

/**
 * Projects from an account's figures: borrowing and repaying move only its
 * debt, and a collateral change adds or removes that token's value at its own
 * limits.
 */
const projectAtDisplayPrices = (
  {
    account,
    definitions,
    holdings,
    isEstimate,
    loanPrices,
    reportedDebtUsd,
    reserveDebts,
  }: {
    readonly account: DisplayAccount;
    readonly definitions: CollateralDefinitions;
    readonly holdings: ReadonlyArray<Holding>;
    readonly isEstimate: boolean;
    readonly loanPrices: ReadonlyMap<MarketId, BigNumber>;
    /** The debt the API reports, without the dust it rounds to nothing. */
    readonly reportedDebtUsd: BigNumber;
    readonly reserveDebts: ReadonlyArray<ReserveDebt>;
  },
  changes: ReadonlyArray<RiskChange>
): Projection | null => {
  const { collateralUsd } = account;
  const { capacity, debt: debtUsd } = debtAndCapacityOf(account);
  const thresholdCapacity = collateralUsd.multipliedBy(
    account.liquidationThreshold
  );
  const before: Valuation = {
    borrowCapacity: collateralUsd.multipliedBy(account.maxLtv),
    collateral: collateralUsd,
    debt: debtUsd,
    liquidationCapacity: capacity,
  };

  const debt = pooledDebtAfter({
    changes: changes.filter(isDebtChange),
    debtUsd,
    loanPrices,
    reserveDebts,
  });
  if (debt === null) return null;
  const valued = changes
    .filter(isCollateralChange)
    .map((change) => collateralMoveOf(change, definitions, holdings));
  if (valued.includes(null)) return null;
  const moves = valued.flatMap((move) => (move ? [move] : []));

  const enabled = holdings.filter((holding) => holding.enabled);
  const allLeaves =
    moves.some(({ leaves }) => leaves.eq(1)) &&
    enabled.every((holding) =>
      moves.some((move) => move.holding === holding && move.leaves.eq(1))
    );
  if (
    !allLeaves &&
    moves.some(({ holding, leaves }) => leaves.gt(0) && !holding?.valueUsd)
  ) {
    return null;
  }

  const isWhole =
    enabled.length === 1 || holdingsMakeTotal(collateralUsd, holdings);
  const moved = (
    now: BigNumber,
    whole: BigNumber,
    weightOf: (definition: CollateralDefinition) => BigNumber
  ) => {
    const joins = sumExact(
      moves.map(({ definition, joinsUsd }) =>
        joinsUsd.multipliedBy(weightOf(definition))
      )
    );
    if (allLeaves) return joins;
    const leaves = sumExact(
      moves.map(({ definition, holding, leaves }) =>
        leaves
          .multipliedBy(holding?.valueUsd ?? 0)
          .multipliedBy(weightOf(definition))
      )
    );
    if (leaves.isZero()) return now.plus(joins);
    // What leaves is taken as a share of the whole, not as dollars: `now` can
    // rest on other limits than the tokens' own, as in e-mode, and on the
    // debt's rounding. The holdings are the whole when they are all there is.
    const known = sumExact(
      enabled.map(({ definition, valueUsd }) =>
        definition && valueUsd
          ? valueUsd.multipliedBy(weightOf(definition))
          : exactZero()
      )
    );
    const base = isWhole ? known : BigNumber.maximum(whole, known);
    if (base.isZero()) return now.plus(joins);
    return now.multipliedBy(base.minus(leaves)).dividedBy(base).plus(joins);
  };

  const after: Valuation = {
    borrowCapacity: moved(
      before.borrowCapacity,
      before.borrowCapacity,
      ({ maxLtv }) => maxLtv
    ),
    collateral: moved(collateralUsd, collateralUsd, () => exactDecimal(1)),
    debt,
    liquidationCapacity: moved(
      before.liquidationCapacity,
      thresholdCapacity,
      ({ liquidationThreshold }) => liquidationThreshold
    ),
  };

  const isExact =
    moves.length === 0 ||
    (allLeaves && moves.every(({ joinsUsd }) => joinsUsd.isZero())) ||
    (moves.every(({ definition }) => definition.consistent) &&
      limitsMatchHoldings({ ...account, holdings }));
  if (!isExact && exceedsAnyLimit({ account, after, enabled, moves })) {
    return null;
  }

  return {
    after,
    before,
    isEstimate: isEstimate && debt.gt(0),
    margin: DISPLAY_MARGIN,
    pricing: "display",
    // The API doesn't see collateral supplied to an isolated market outside
    // it, which could back an estimated borrow.
    sure: !isEstimate && isExact,
    totals: {
      collateralUsd: after.collateral,
      debtUsd: totalDebtAfter(reportedDebtUsd, debt, debt.minus(debtUsd)),
    },
  };
};

const getLoanPrices = (markets: ReadonlyArray<Market>) =>
  new Map(markets.map((market) => [market.id, market.loanTokenPriceUsd]));

/** A pooled account: every enabled collateral backs every debt. */
export const makeAccountRiskPosition = ({
  markets,
  snapshot,
  upToDate,
}: {
  readonly markets: ReadonlyArray<Market>;
  readonly snapshot: BorrowAccountSnapshot | null;
  readonly upToDate: boolean;
}): RiskPosition => {
  const definitions = getCollateralDefinitions(markets);
  const loanPrices = getLoanPrices(markets);
  const account: DisplayAccount = {
    collateralUsd: snapshot?.totalCollateralUsd ?? exactZero(),
    debtUsd: getAccountDebtUsd({ loanPrices, snapshot }),
    healthFactor: snapshot?.healthFactor ?? null,
    liquidationThreshold: snapshot?.liquidationThreshold ?? exactZero(),
    maxLtv: snapshot?.maxLtv ?? exactZero(),
  };
  const reportedDebtUsd = snapshot?.totalBorrowedUsd ?? exactZero();
  const reserveDebts = (snapshot?.debtBalances ?? [])
    .filter(({ balance }) => balance.gt(0))
    .map((debtBalance): ReserveDebt => {
      const valueUsd = getDebtUsd({
        debtBalance,
        loanTokenPriceUsd: loanPrices.get(debtBalance.marketId) ?? exactZero(),
      });
      return {
        amount: debtBalance.balance,
        marketId: debtBalance.marketId,
        valueUsd: valueUsd.gt(0) ? valueUsd : null,
      };
    });
  const holdings = getHoldings({
    definitions,
    supplyBalances: snapshot?.supplyBalances ?? [],
  });
  // The API sends zero limits for an account without collateral.
  const hasLimits = account.liquidationThreshold.gt(0);

  return makeRiskPosition({
    current: {
      healthFactor: account.healthFactor,
      liquidationThreshold: hasLimits ? account.liquidationThreshold : null,
      ltv: snapshot?.currentLtv ?? exactZero(),
      maxLtv: hasLimits ? account.maxLtv : null,
    },
    project: (changes) =>
      projectAtDisplayPrices(
        {
          account,
          definitions,
          holdings,
          isEstimate: false,
          loanPrices,
          reportedDebtUsd,
          reserveDebts,
        },
        changes
      ),
    totals: {
      collateralUsd: account.collateralUsd,
      debtUsd: reportedDebtUsd,
    },
    upToDate,
  });
};

/**
 * An isolated position in loan tokens at the protocol's oracle price, which
 * the API doesn't send but its risk figures imply.
 */
type OracleAnchor = {
  readonly debt: BigNumber;
  readonly liquidationCapacity: BigNumber;
  readonly liquidationThreshold: BigNumber;
  /** How many times the capacity a debt must pass to be surely rejected. */
  readonly margin: BigNumber;
};

/** The API rounds loan prices and headroom to the cent. */
const HALF_CENT = exactDecimal("0.005");

const getOracleAnchor = ({
  debt,
  market,
  positionState,
}: {
  readonly debt: BigNumber;
  readonly market: Market;
  readonly positionState: NonNullable<SupplyBalance["positionState"]>;
}): OracleAnchor | null => {
  const { availableToBorrowUsd, healthFactor, liquidationThreshold } =
    positionState;
  if (!liquidationThreshold.gt(0)) return null;
  // The LTV has four decimals too, but few of them carry anything when the
  // debt is small. The health factor is then large, so all of them do.
  if (debt.gt(0)) {
    return (
      healthFactor && {
        debt,
        liquidationCapacity: healthFactor.multipliedBy(debt),
        liquidationThreshold,
        margin: ORACLE_MARGIN,
      }
    );
  }

  // The API may cap headroom by what the market can lend, and price both with
  // more places than the market's loan price has. Headroom that could be
  // capped at any price rounding to that one says nothing about the collateral.
  const { availableLiquidity, loanTokenPriceUsd } = market;
  const lowestPriceUsd = loanTokenPriceUsd.minus(HALF_CENT);
  const highestHeadroomUsd = availableToBorrowUsd.plus(HALF_CENT);
  if (
    !availableToBorrowUsd.gt(0) ||
    !lowestPriceUsd.gt(0) ||
    highestHeadroomUsd.gte(availableLiquidity.multipliedBy(lowestPriceUsd))
  ) {
    return null;
  }
  const liquidationCapacity = availableToBorrowUsd.dividedBy(loanTokenPriceUsd);
  return {
    debt,
    liquidationCapacity,
    liquidationThreshold,
    margin: highestHeadroomUsd
      .dividedBy(lowestPriceUsd)
      .dividedBy(liquidationCapacity)
      .multipliedBy(ORACLE_MARGIN),
  };
};

const projectFromAnchor = (
  {
    anchor,
    holdings,
    market,
    totals,
    definitions,
  }: {
    readonly anchor: OracleAnchor;
    readonly definitions: CollateralDefinitions;
    readonly holdings: ReadonlyArray<Holding>;
    readonly market: Market;
    readonly totals: RiskPosition["totals"];
  },
  changes: ReadonlyArray<RiskChange>
): Projection | null => {
  const [holding] = holdings;
  const collateralChanges = changes.filter(isCollateralChange);
  if (collateralChanges.some(({ tokenId }) => tokenId !== holding?.tokenId)) {
    return null;
  }
  const debt = changes
    .filter(isDebtChange)
    .reduce(
      (owed, change) =>
        change.type === "borrow"
          ? owed.plus(change.amount)
          : BigNumber.maximum(owed.minus(change.amount), 0),
      anchor.debt
    );
  const held = holding?.amount ?? exactZero();
  // An isolated market has no collateral switch, so its collateral only
  // comes in or goes out.
  const amount = collateralChanges.reduce((now, change) => {
    if (change.type === "supply") return now.plus(change.amount);
    return change.type === "withdraw"
      ? BigNumber.maximum(now.minus(change.amount), 0)
      : now;
  }, held);

  const valued = (liquidationCapacity: BigNumber, owed: BigNumber) => ({
    // An isolated market lends up to its liquidation threshold.
    borrowCapacity: liquidationCapacity,
    collateral: liquidationCapacity.dividedBy(anchor.liquidationThreshold),
    debt: owed,
    liquidationCapacity,
  });
  const share = (now: BigNumber) =>
    amount.eq(held) ? now : now.multipliedBy(amount).dividedBy(held);
  const priceUsd = holding
    ? definitions.get(holding.tokenId)?.priceUsd
    : undefined;
  const suppliedUsd = priceUsd?.gt(0)
    ? totals.collateralUsd.plus(amount.minus(held).multipliedBy(priceUsd))
    : null;
  const debtUsd = market.loanTokenPriceUsd.gt(0)
    ? totalDebtAfter(
        totals.debtUsd,
        debt,
        debt.minus(anchor.debt).multipliedBy(market.loanTokenPriceUsd)
      )
    : null;

  return {
    after: valued(share(anchor.liquidationCapacity), debt),
    before: valued(anchor.liquidationCapacity, anchor.debt),
    isEstimate: false,
    margin: anchor.margin,
    pricing: "oracle",
    sure: true,
    totals: {
      collateralUsd: amount.gt(held)
        ? suppliedUsd
        : share(totals.collateralUsd),
      debtUsd,
    },
  };
};

/** One isolated market: its single collateral backs only its own debt. */
export const makeMarketRiskPosition = ({
  debtBalance,
  market,
  supplyBalances,
  upToDate,
}: {
  readonly debtBalance: DebtBalance | null;
  readonly market: Market;
  readonly supplyBalances: ReadonlyArray<SupplyBalance>;
  readonly upToDate: boolean;
}): RiskPosition => {
  const debt = debtBalance?.balance ?? exactZero();
  const positionState =
    supplyBalances.find((balance) => balance.positionState)?.positionState ??
    null;
  const marketLimits = deriveMarketRiskLimits(market);
  const limits = positionState
    ? {
        liquidationThreshold: positionState.liquidationThreshold,
        maxLtv: positionState.liquidationThreshold,
      }
    : null;
  const definitions = new Map(
    [...getCollateralDefinitions([market])].map(([tokenId, definition]) => [
      tokenId,
      { ...definition, ...limits },
    ])
  );
  const holdings = getHoldings({ definitions, supplyBalances });
  const totals = {
    collateralUsd: sumExact(
      holdings.map(({ valueUsd }) => valueUsd ?? exactZero())
    ),
    debtUsd: debtBalance
      ? getDebtUsd({
          debtBalance,
          loanTokenPriceUsd: market.loanTokenPriceUsd,
        })
      : exactZero(),
  };
  const anchor =
    positionState && getOracleAnchor({ debt, market, positionState });

  const project = (changes: ReadonlyArray<RiskChange>) => {
    if (anchor) {
      return projectFromAnchor(
        { anchor, definitions, holdings, market, totals },
        changes
      );
    }
    // Display prices stand in only for a position nothing is owed on: with
    // debt they would replace the protocol's own risk.
    if (debt.gt(0) || holdings.some(({ valueUsd }) => valueUsd === null)) {
      return null;
    }
    return projectAtDisplayPrices(
      {
        account: {
          collateralUsd: totals.collateralUsd,
          debtUsd: exactZero(),
          healthFactor: null,
          liquidationThreshold:
            limits?.liquidationThreshold ??
            marketLimits.liquidationThreshold ??
            exactZero(),
          maxLtv: limits?.maxLtv ?? marketLimits.maxLtv ?? exactZero(),
        },
        definitions,
        holdings,
        isEstimate: true,
        loanPrices: getLoanPrices([market]),
        reportedDebtUsd: exactZero(),
        reserveDebts: [],
      },
      changes
    );
  };

  const currentOf = (): RiskFigures | null => {
    if (positionState) {
      return {
        healthFactor: positionState.healthFactor,
        liquidationThreshold: positionState.liquidationThreshold,
        ltv: positionState.currentLtv,
        maxLtv: positionState.liquidationThreshold,
      };
    }
    return debt.gt(0)
      ? null
      : {
          healthFactor: null,
          liquidationThreshold: marketLimits.liquidationThreshold,
          ltv: exactZero(),
          maxLtv: marketLimits.maxLtv,
        };
  };

  return makeRiskPosition({ current: currentOf(), project, totals, upToDate });
};
