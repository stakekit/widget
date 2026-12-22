import type BigNumber from "bignumber.js";
import { Data, Option } from "effect";
import type { AsyncResult as AtomAsyncResult } from "effect/reactivity/AsyncResult";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import {
  type BorrowPositions,
  emptyBorrowPositions,
} from "../../../../domain/borrow/borrow-positions.ts";
import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import {
  decodeTokenId,
  type MarketId,
  type TokenId,
} from "../../../../domain/borrow/ids.ts";
import type { Integration } from "../../../../domain/borrow/integration.ts";
import type { MarketPosition } from "../../../../domain/borrow/market-position.ts";
import {
  isListedBorrowMarket,
  type Market,
} from "../../../../domain/borrow/market.ts";
import type { BorrowNetwork } from "../../../../domain/borrow/network.ts";
import type {
  RiskGateBlockReason,
  RiskGateWarning,
} from "../../../../domain/borrow/risk-gate.ts";
import { exactDecimal, exactZero } from "../../../../domain/finance/exact.ts";
import type { TokenBalance } from "../../../../domain/finance/models.ts";
import type { WalletScopeKey } from "../../../../domain/wallet/wallet-scope.ts";
import type { BorrowReadError } from "../../../../queries/borrow-resource-error.ts";
import {
  type Presentable,
  toPresentable,
} from "../../../../shared/effect/async-result.ts";
import {
  type BorrowActionPreparation,
  type BorrowConstraintWarning,
  type BorrowMarketWalletBalances,
  deriveBorrowMarketWalletBalances,
  getBorrowActionRiskBlock,
  type OpenPositionProjection,
  prepareBorrowAction,
} from "../../action-preparation/index.ts";
import {
  type BorrowCollateralOption,
  rankBorrowCollateralOptions,
} from "./market-groups.ts";

export type BorrowFormIntent = {
  readonly borrowAmount: string;
  readonly collateralAmount: string;
  readonly selectedCollateralTokenId: TokenId | null;
  readonly selectedMarketId: MarketId | null;
};

export type BorrowFormAction =
  | {
      readonly type: "borrowAmount/set";
      readonly amount: BigNumber | number | string;
    }
  | {
      readonly type: "collateralAmount/set";
      readonly amount: BigNumber | number | string;
    }
  | {
      readonly type: "collateralToken/select";
      readonly tokenId: TokenId;
    }
  | {
      readonly type: "market/select";
      readonly marketId: MarketId;
    }
  | {
      readonly type: "amounts/clear";
    };

type BorrowFormValidation = {
  readonly borrowAmountGreaterThanAvailable: boolean;
  readonly collateralAmountGreaterThanBalance: boolean;
  readonly hasAmounts: boolean;
  /** The chosen market doesn't lend now, though it is kept with its draft. */
  readonly lendingPaused: boolean;
  readonly projectedDebtBelowMinimum: boolean;
  /** The limit the Risk Gate blocks on. */
  readonly riskBlock: RiskGateBlockReason | null;
  /** Added risk the user can still submit; never set with a block. */
  readonly riskWarning: RiskGateWarning | null;
};

export type BorrowFormProjection = {
  readonly borrowMaxAmount: BigNumber;
  readonly borrowUsd: BigNumber;
  readonly collateralMaxAmount: BigNumber;
  readonly collateralUsd: BigNumber;
  readonly existingCollateralUsd: BigNumber | null;
  readonly existingDebtUsd: BigNumber | null;
  readonly currentHealthFactor: BigNumber | null;
  readonly currentLtv: BigNumber | null;
  readonly maxLtv: BigNumber | null;
  readonly projectedCollateralUsd: BigNumber | null;
  readonly projectedDebtUsd: BigNumber | null;
  readonly projectedHealthFactor: BigNumber | null;
  readonly projectedLtv: BigNumber | null;
  /**
   * `pending` until the form has the facts to project; `unavailable` once it
   * has them but the position's figures can't be projected.
   */
  readonly riskStatus: "available" | "unavailable" | "pending";
  /** The projection rests on display prices, with no protocol figure behind it. */
  readonly riskIsEstimate: boolean;
};

export type BorrowEntryView = {
  readonly borrowAmount: BigNumber;
  readonly canSelectCollateralMaxAmount: boolean;
  readonly catalogResetNotice: boolean;
  /** Collateral for the selected market: listed, or chosen. Default first. */
  readonly collateralOptions: ReadonlyArray<BorrowCollateralOption>;
  readonly collateralAmount: BigNumber;
  readonly integrations: ReadonlyArray<Integration>;
  readonly integrationsView: Presentable<
    ReadonlyArray<Integration>,
    BorrowReadError
  >;
  readonly isActionReady: boolean;
  /** The read Review still needs. A failure can be retried without losing the draft. */
  readonly missingRead: "position" | "balance" | "catalog" | null;
  /** The catalog's listed markets and the chosen one; empty until it loads. */
  readonly markets: ReadonlyArray<Market>;
  readonly marketsView: Presentable<ReadonlyArray<Market>, BorrowReadError>;
  /** False when the figures rest on the chosen integration as last read. */
  readonly positionUpToDate: boolean;
  readonly preparation: BorrowActionPreparation<OpenPositionProjection> | null;
  readonly projection: BorrowFormProjection;
  readonly selectedCollateralBalance:
    | BorrowMarketWalletBalances["selectedCollateralToken"]
    | null;
  readonly selectedCollateralToken: CollateralToken | null;
  readonly selectedCollateralTokenId: TokenId | null;
  readonly selectedIntegration: Integration | null;
  readonly selectedMarket: Market | null;
  readonly selectedMarketPosition: MarketPosition | null;
  readonly selectedMarketId: MarketId | null;
  readonly validation: BorrowFormValidation;
};

export class BorrowEntryKey extends Data.Class<{
  readonly network: BorrowNetwork;
  readonly scope: WalletScopeKey;
}> {}

export const makeDefaultBorrowFormIntent = (): BorrowFormIntent => ({
  borrowAmount: "0",
  collateralAmount: "0",
  selectedCollateralTokenId: null,
  selectedMarketId: null,
});

export const pinBorrowFormDefaults = ({
  intent,
  markets,
  tokenBalances,
}: {
  readonly intent: BorrowFormIntent;
  readonly markets: ReadonlyArray<Market>;
  readonly tokenBalances: ReadonlyArray<TokenBalance> | null;
}): BorrowFormIntent => {
  const selectedMarket =
    markets.find((market) => market.id === intent.selectedMarketId) ??
    markets.find(isListedBorrowMarket) ??
    null;
  const defaultCollateralToken = selectedMarket
    ? (rankBorrowCollateralOptions({
        balances: tokenBalances,
        market: selectedMarket,
      })[0]?.collateralToken ?? null)
    : null;

  return {
    ...intent,
    selectedCollateralTokenId:
      intent.selectedCollateralTokenId ??
      (defaultCollateralToken
        ? decodeTokenId(defaultCollateralToken.token)
        : null),
    selectedMarketId: intent.selectedMarketId ?? selectedMarket?.id ?? null,
  };
};

const toAmountString = (amount: BigNumber | number | string) =>
  exactDecimal(amount).toString(10);

export const applyBorrowFormAction = ({
  action,
  intent,
}: {
  readonly action: BorrowFormAction;
  readonly intent: BorrowFormIntent;
}): BorrowFormIntent => {
  switch (action.type) {
    case "borrowAmount/set":
      return {
        ...intent,
        borrowAmount: toAmountString(action.amount),
      };
    case "collateralAmount/set":
      return {
        ...intent,
        collateralAmount: toAmountString(action.amount),
      };
    case "collateralToken/select":
      if (intent.selectedCollateralTokenId === action.tokenId) return intent;
      return {
        ...intent,
        collateralAmount: "0",
        selectedCollateralTokenId: action.tokenId,
      };
    case "market/select":
      if (intent.selectedMarketId === action.marketId) return intent;
      return {
        ...intent,
        borrowAmount: "0",
        collateralAmount: "0",
        selectedCollateralTokenId: null,
        selectedMarketId: action.marketId,
      };
    case "amounts/clear":
      return { ...intent, borrowAmount: "0", collateralAmount: "0" };
  }
};

const getSelectedMarket = ({
  intent,
  markets,
}: {
  readonly intent: BorrowFormIntent;
  readonly markets: ReadonlyArray<Market>;
}) => {
  if (intent.selectedMarketId === null) {
    return markets[0] ?? null;
  }

  return (
    markets.find((market) => market.id === intent.selectedMarketId) ?? null
  );
};

const getSelectedCollateralToken = ({
  collateralOptions,
  intent,
}: {
  readonly collateralOptions: ReadonlyArray<BorrowCollateralOption>;
  readonly intent: BorrowFormIntent;
}) => {
  if (intent.selectedCollateralTokenId === null) {
    return collateralOptions[0]?.collateralToken ?? null;
  }

  return (
    collateralOptions.find(
      ({ collateralToken }) =>
        decodeTokenId(collateralToken.token) ===
        intent.selectedCollateralTokenId
    )?.collateralToken ?? null
  );
};

export const shouldResetBorrowFormForCatalog = ({
  intent,
  markets,
}: {
  readonly intent: BorrowFormIntent;
  readonly markets: ReadonlyArray<Market>;
}) => {
  if (intent.selectedMarketId === null) {
    return false;
  }

  const selectedMarket = markets.find(
    (market) => market.id === intent.selectedMarketId
  );

  if (!selectedMarket) {
    return true;
  }

  if (intent.selectedCollateralTokenId === null) {
    return false;
  }

  return !selectedMarket.collateralTokens.some(
    (collateralToken) =>
      decodeTokenId(collateralToken.token) === intent.selectedCollateralTokenId
  );
};

export const resolveBorrowEntryView = ({
  integrationsResult,
  intent,
  key,
  marketsResult,
  positionsResult = AsyncResult.success(emptyBorrowPositions),
  tokenBalances,
  tokenBalancesAvailable = true,
}: {
  readonly integrationsResult: AtomAsyncResult<
    ReadonlyArray<Integration>,
    BorrowReadError
  >;
  readonly intent: BorrowFormIntent;
  readonly key: BorrowEntryKey;
  readonly marketsResult: AtomAsyncResult<
    ReadonlyArray<Market>,
    BorrowReadError
  >;
  readonly positionsResult?: AtomAsyncResult<BorrowPositions, BorrowReadError>;
  readonly tokenBalances: ReadonlyArray<TokenBalance>;
  readonly tokenBalancesAvailable?: boolean;
}): BorrowEntryView => {
  // Liquidity and rates move with every refetch, and a market lent out to the
  // last token stops lending. The market the user chose stays through that, so
  // what they typed for it does too.
  const markets = AsyncResult.getOrElse(marketsResult, () => []).filter(
    (market) =>
      isListedBorrowMarket(market) || market.id === intent.selectedMarketId
  );
  const integrations = AsyncResult.getOrElse(integrationsResult, () => []);
  const positions = positionsResult.pipe(AsyncResult.value, Option.getOrNull);
  const selectedMarket = getSelectedMarket({ intent, markets });
  const selectedMarketId = selectedMarket?.id ?? null;
  const selectedMarketPosition =
    selectedMarket && positions
      ? (positions.items.find(
          (position) => position.id === selectedMarket.id
        ) ?? null)
      : null;
  const collateralOptions = selectedMarket
    ? rankBorrowCollateralOptions({
        balances: tokenBalancesAvailable ? tokenBalances : null,
        chosenTokenId: intent.selectedCollateralTokenId,
        market: selectedMarket,
      })
    : [];
  const selectedCollateralToken = getSelectedCollateralToken({
    collateralOptions,
    intent,
  });
  const selectedCollateralTokenId = selectedCollateralToken
    ? decodeTokenId(selectedCollateralToken.token)
    : null;
  const integrationsById = new Map(
    integrations.map((integration) => [integration.id, integration])
  );
  const selectedIntegration = selectedMarket
    ? (integrationsById.get(selectedMarket.integrationId) ?? null)
    : null;
  const walletBalances =
    selectedMarket && tokenBalancesAvailable
      ? deriveBorrowMarketWalletBalances({
          balances: tokenBalances,
          market: selectedMarket,
          selectedCollateralTokenId,
        })
      : null;
  const selectedCollateralBalance =
    walletBalances?.selectedCollateralToken ?? null;
  const borrowAmount = exactDecimal(intent.borrowAmount || 0);
  const collateralAmount = exactDecimal(intent.collateralAmount || 0);
  // Only the chosen market's integration has to be read, not every one.
  const positionKnown =
    positions !== null &&
    (selectedMarket === null || positions.riskFor(selectedMarket) !== null);
  const requiredRead = () => {
    if (borrowAmount.gt(0) && !positionKnown) return "position";
    if (collateralAmount.gt(0) && !tokenBalancesAvailable) return "balance";
    return null;
  };
  const missing = requiredRead();
  const preparation =
    selectedMarket && selectedCollateralToken && missing === null
      ? prepareBorrowAction({
          _tag: "OpenPositionDraft",
          address: key.scope.address,
          borrowAmount,
          collateralAmount,
          collateralToken: selectedCollateralToken,
          integrations,
          market: selectedMarket,
          positions,
          tokenBalances,
        })
      : null;
  const preparedProjection = preparation?.projection ?? null;
  const financials = preparedProjection?.financials;
  const currentRisk = preparedProjection?.risk?.current ?? null;
  const proposal = preparedProjection?.risk?.proposal ?? null;
  const projectedRisk = proposal?.figures ?? null;
  const hasAmounts = borrowAmount.gt(0) || collateralAmount.gt(0);
  const warnings: ReadonlyArray<BorrowConstraintWarning> =
    preparation?._tag === "Ready" ? preparation.warnings : [];
  const borrowAmountGreaterThanAvailable = warnings.includes(
    "AmountExceedsAvailableLiquidity"
  );
  const collateralAmountGreaterThanBalance = warnings.includes(
    "AmountExceedsWalletBalance"
  );
  const riskBlock = getBorrowActionRiskBlock(preparation);
  const verdict = proposal?.verdict;
  const riskWarning =
    preparation?._tag === "Ready" && verdict?._tag === "Warn"
      ? (verdict.warnings[0] ?? null)
      : null;
  const projectedDebtBelowMinimum = warnings.includes(
    "ProjectedDebtBelowMarketMinimum"
  );
  const getRiskStatus = () => {
    if (!preparedProjection || AsyncResult.isInitial(positionsResult)) {
      return "pending";
    }
    return projectedRisk === null ? "unavailable" : "available";
  };
  const lendingPaused = selectedMarket?.isBorrowEnabled === false;
  const isActionReady =
    preparation?._tag === "Ready" &&
    !(lendingPaused && borrowAmount.gt(0)) &&
    !AsyncResult.isFailure(marketsResult) &&
    riskBlock === null;
  const projection: BorrowFormProjection = {
    borrowMaxAmount: preparedProjection?.borrowMaxAmount ?? exactZero(),
    borrowUsd: preparedProjection?.borrowUsd ?? exactZero(),
    collateralMaxAmount: selectedCollateralBalance?.amountValue ?? exactZero(),
    collateralUsd: preparedProjection?.collateralUsd ?? exactZero(),
    existingCollateralUsd: financials?.existingCollateralUsd ?? null,
    existingDebtUsd: financials?.existingDebtUsd ?? null,
    currentLtv: currentRisk?.ltv ?? null,
    currentHealthFactor: currentRisk?.healthFactor ?? null,
    maxLtv: projectedRisk?.maxLtv ?? currentRisk?.maxLtv ?? null,
    projectedCollateralUsd: financials?.projectedCollateralUsd ?? null,
    projectedDebtUsd: financials?.projectedDebtUsd ?? null,
    projectedHealthFactor: projectedRisk?.healthFactor ?? null,
    projectedLtv: projectedRisk?.ltv ?? null,
    riskIsEstimate: proposal?.isEstimate ?? false,
    riskStatus: getRiskStatus(),
  };

  return {
    borrowAmount,
    canSelectCollateralMaxAmount:
      !!selectedMarket && projection.collateralMaxAmount.gt(0),
    catalogResetNotice: false,
    collateralAmount,
    collateralOptions,
    integrations,
    integrationsView: toPresentable(integrationsResult),
    isActionReady,
    missingRead: AsyncResult.isFailure(marketsResult) ? "catalog" : missing,
    markets,
    marketsView: toPresentable(marketsResult),
    positionUpToDate: !positions?.unchecked.some(
      ({ id, kept }) => kept && id === selectedMarket?.integrationId
    ),
    preparation,
    projection,
    selectedCollateralBalance,
    selectedCollateralToken,
    selectedCollateralTokenId,
    selectedIntegration,
    selectedMarket,
    selectedMarketPosition,
    selectedMarketId,
    validation: {
      borrowAmountGreaterThanAvailable,
      collateralAmountGreaterThanBalance,
      hasAmounts,
      lendingPaused,
      projectedDebtBelowMinimum,
      riskBlock,
      riskWarning,
    },
  };
};
