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
import type { RiskGateBlockReason, RiskGateVerdict } from "./risk-gate.ts";

type ChangeAmount = {
  readonly amount: BigNumber;
  /**
   * What moves when no fee is charged, for an `amount` that includes one the
   * API only estimates. The Risk Gate blocks on this alone.
   */
  readonly amountWithoutFee?: BigNumber;
};
type DebtChange = ChangeAmount & {
  readonly marketId: MarketId;
  readonly type: "borrow" | "repay";
};
type CollateralChange =
  | (ChangeAmount & {
      readonly tokenId: TokenId;
      readonly type: "supply" | "withdraw";
    })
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
  /**
   * The most the protocol can make of what the change leaves, which blocks
   * rest on; null when that isn't known.
   */
  readonly atMost: Valuation | null;
  readonly before: Valuation;
  readonly isEstimate: boolean;
  readonly pricing: "display" | "oracle";
  readonly totals: RiskProposal["totals"];
};

/**
 * How many times a limit a debt must pass before the protocol surely rejects
 * it (ADR 0012).
 */
const MARGINS = {
  /** Display prices can differ from the protocol's oracle. */
  display: exactDecimal("1.05"),
  /** An oracle-anchored figure is rounded and up to a minute old. */
  oracle: exactDecimal("1.001"),
};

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
 * The limit a change that adds risk surely crosses, null when none. The
 * health factor bounds every such change. Max LTV bounds only debt added to a
 * pooled account: its protocol doesn't check it on a withdrawal, and an
 * isolated market's enforces only the liquidation threshold.
 */
const crossedLimit = ({
  atMost,
  before,
  pricing,
}: Projection): RiskGateBlockReason | null => {
  if (!atMost) return null;
  const { borrowCapacity, collateral, debt, liquidationCapacity } = atMost;
  const isPast = (capacity: BigNumber) =>
    capacity.multipliedBy(MARGINS[pricing]).lt(debt);
  if (isPast(liquidationCapacity)) return "healthFactor";
  return pricing === "display" &&
    debt.gt(before.debt) &&
    (isPast(borrowCapacity) || debt.gte(collateral))
    ? "ltv"
    : null;
};

/**
 * The Risk Gate: the single allow, warn, or block decision for a projected
 * change. It judges only changes that add risk, and blocks only those it is
 * sure the protocol rejects.
 */
const judge = (
  { after, before }: Projection,
  /** The change without estimated fees; null when nothing about it is sure. */
  certain: Projection | null
): RiskGateVerdict => {
  const { borrowCapacity, debt, liquidationCapacity } = after;
  const addsRisk =
    debt.gt(before.debt) ||
    liquidationCapacity.lt(before.liquidationCapacity) ||
    borrowCapacity.lt(before.borrowCapacity);
  if (!addsRisk) return allow;

  const reason = certain && crossedLimit(certain);
  if (reason) return { _tag: "Block", reason };

  return debt.gt(liquidationCapacity) || debt.gt(borrowCapacity)
    ? ({ _tag: "Warn", warnings: ["RiskCapacityExceeded"] } as const)
    : allow;
};

const withoutEstimatedFee = (change: RiskChange): RiskChange =>
  "amount" in change && change.amountWithoutFee
    ? { ...change, amount: change.amountWithoutFee }
    : change;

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
    if (projection === null) {
      return {
        figures: null,
        isEstimate: false,
        totals: { collateralUsd: null, debtUsd: null },
        verdict: judgeUnavailable(current, changes),
      };
    }
    const withoutFees = changes.some(
      (change) => "amount" in change && change.amountWithoutFee
    )
      ? project(changes.map(withoutEstimatedFee))
      : projection;
    return {
      figures: figuresOf(projection.after),
      isEstimate: projection.isEstimate,
      totals: projection.totals,
      // An account as last read can have changed since.
      verdict: judge(projection, upToDate ? withoutFees : null),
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

  const isConsistent = moves.every(({ definition }) => definition.consistent);
  const limitsMatch =
    isConsistent && limitsMatchHoldings({ ...account, holdings });
  const isWhole =
    enabled.length === 1 || holdingsMakeTotal(collateralUsd, holdings);
  /**
   * The most that surely stays once `leaves` is gone, `known` being what the
   * holdings make at their own limits. An account's limits can be above them,
   * as in e-mode, and don't show which holding that is for: what leaves takes
   * all of it, as far as its value allows.
   */
  const surelyStays = (
    now: BigNumber,
    known: BigNumber,
    leaves: BigNumber,
    weightOf: (definition: CollateralDefinition) => BigNumber
  ) => {
    const above = BigNumber.maximum(now.minus(known), 0);
    const aboveLeaves = sumExact(
      moves.map((move) =>
        BigNumber.minimum(
          above,
          weightOf(move.definition)
            .negated()
            .plus(1)
            .multipliedBy(move.holding?.valueUsd ?? 0)
        ).multipliedBy(move.leaves)
      )
    );
    return known
      .minus(leaves)
      .plus(above)
      .minus(BigNumber.minimum(aboveLeaves, above));
  };
  const moved = (
    now: BigNumber,
    whole: BigNumber,
    weightOf: (definition: CollateralDefinition) => BigNumber,
    joinsInFull: (move: CollateralMove) => boolean
  ) => {
    const joins = sumExact(
      moves.map((move) =>
        joinsInFull(move)
          ? move.joinsUsd
          : move.joinsUsd.multipliedBy(weightOf(move.definition))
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
    const share = now.multipliedBy(base.minus(leaves)).dividedBy(base);
    const stays =
      limitsMatch || !isWhole
        ? share
        : BigNumber.minimum(share, surelyStays(now, known, leaves, weightOf));
    return stays.plus(joins);
  };

  const valuedWith = (
    joinsInFull: (move: CollateralMove) => boolean
  ): Valuation => ({
    borrowCapacity: moved(
      before.borrowCapacity,
      before.borrowCapacity,
      ({ maxLtv }) => maxLtv,
      joinsInFull
    ),
    collateral: moved(
      collateralUsd,
      collateralUsd,
      () => exactDecimal(1),
      joinsInFull
    ),
    debt,
    liquidationCapacity: moved(
      before.liquidationCapacity,
      thresholdCapacity,
      ({ liquidationThreshold }) => liquidationThreshold,
      joinsInFull
    ),
  });
  const after = valuedWith(() => false);

  const isExact =
    limitsMatch ||
    moves.length === 0 ||
    (allLeaves && moves.every(({ joinsUsd }) => joinsUsd.isZero()));
  if (!isExact && exceedsAnyLimit({ account, after, enabled, moves })) {
    return null;
  }
  // The API doesn't see collateral supplied to an isolated market outside it,
  // which could back an estimated borrow.
  const isBounded =
    !isEstimate &&
    (isExact || (isConsistent && moves.every(({ leaves }) => leaves.isZero())));

  return {
    after,
    // The account's limits don't show how e-mode would value collateral that
    // starts backing it, but no category counts it for more than its worth.
    atMost: isBounded
      ? valuedWith(({ holding }) => !limitsMatch || !holding?.enabled)
      : null,
    before,
    isEstimate: isEstimate && debt.gt(0),
    pricing: "display",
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
};

/** The API rounds loan prices and headroom to the cent. */
const HALF_CENT = exactDecimal("0.005");

const getOracleAnchor = ({
  collateralUsd,
  debt,
  market,
  positionState,
}: {
  /** At display prices. */
  readonly collateralUsd: BigNumber;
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
      }
    );
  }

  // The API may cap headroom by what the market can lend, and price both with
  // more places than the market's loan price has. Headroom that could be
  // capped at any price rounding to that one says nothing about the collateral.
  // The market is read at another moment, so its liquidity then is unknown:
  // headroom short of what the collateral backs may have been capped by it.
  const { availableLiquidity, loanTokenPriceUsd } = market;
  const lowestPriceUsd = loanTokenPriceUsd.minus(HALF_CENT);
  const highestHeadroomUsd = availableToBorrowUsd.plus(HALF_CENT);
  if (
    !availableToBorrowUsd.gt(0) ||
    !lowestPriceUsd.gt(0) ||
    highestHeadroomUsd.gte(availableLiquidity.multipliedBy(lowestPriceUsd)) ||
    highestHeadroomUsd
      .multipliedBy(MARGINS.display)
      .lt(collateralUsd.multipliedBy(liquidationThreshold))
  ) {
    return null;
  }
  return {
    debt,
    liquidationCapacity: availableToBorrowUsd.dividedBy(loanTokenPriceUsd),
    liquidationThreshold,
  };
};

const projectFromAnchor = (
  {
    anchor,
    holdings,
    market,
    maxLtv,
    totals,
    definitions,
  }: {
    readonly anchor: OracleAnchor;
    readonly definitions: CollateralDefinitions;
    readonly holdings: ReadonlyArray<Holding>;
    readonly market: Market;
    readonly maxLtv: BigNumber;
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
    borrowCapacity: liquidationCapacity
      .multipliedBy(maxLtv)
      .dividedBy(anchor.liquidationThreshold),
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

  const after = valued(share(anchor.liquidationCapacity), debt);

  return {
    after,
    // Without debt the anchor is headroom, priced and capped by a market read
    // at another moment than this one.
    atMost: anchor.debt.gt(0) ? after : null,
    before: valued(anchor.liquidationCapacity, anchor.debt),
    isEstimate: false,
    pricing: "oracle",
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
  // A position carries only its liquidation threshold. Its market's max LTV
  // can be lower, as Lista's is.
  const liquidationThreshold =
    positionState?.liquidationThreshold ?? marketLimits.liquidationThreshold;
  const limits = {
    liquidationThreshold,
    maxLtv: marketLimits.maxLtv ?? liquidationThreshold,
  };
  const definitions = new Map(
    [...getCollateralDefinitions([market])].map(([tokenId, definition]) => [
      tokenId,
      {
        ...definition,
        liquidationThreshold:
          liquidationThreshold ?? definition.liquidationThreshold,
      },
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
    positionState &&
    getOracleAnchor({
      collateralUsd: totals.collateralUsd,
      debt,
      market,
      positionState,
    });

  const project = (changes: ReadonlyArray<RiskChange>) => {
    if (anchor) {
      return projectFromAnchor(
        {
          anchor,
          definitions,
          holdings,
          market,
          maxLtv: limits.maxLtv ?? anchor.liquidationThreshold,
          totals,
        },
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
          liquidationThreshold: limits.liquidationThreshold ?? exactZero(),
          maxLtv: limits.maxLtv ?? exactZero(),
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
        ltv: positionState.currentLtv,
        ...limits,
      };
    }
    return debt.gt(0)
      ? null
      : { healthFactor: null, ltv: exactZero(), ...limits };
  };

  return makeRiskPosition({ current: currentOf(), project, totals, upToDate });
};
