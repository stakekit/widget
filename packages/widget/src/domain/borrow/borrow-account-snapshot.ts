import { Schema, Struct } from "effect";

import * as BorrowApi from "../../generated/api/borrow.ts";
import { ExactBaseUnitAmount, ExactDecimal } from "../finance/scalars.ts";
import { IntegrationId, MarketId, TokenAddress, WalletAddress } from "./ids.ts";
import { BorrowNetwork } from "./network.ts";
import { PendingActions } from "./pending-action.ts";
import { NonNegativeRiskValue, RiskRatio } from "./risk-values.ts";

const IsolatedRiskSnapshot = Schema.Struct({
  availableToBorrowUsd: NonNegativeRiskValue,
  currentLtv: NonNegativeRiskValue,
  healthFactor: Schema.NullOr(NonNegativeRiskValue),
  liquidationThreshold: RiskRatio,
});

export const SupplyBalance = Schema.Struct({
  ...Struct.pick(BorrowApi.SupplyBalanceDto.fields, [
    "tokenSymbol",
    "isCollateral",
  ]),
  apy: ExactDecimal,
  balance: NonNegativeRiskValue,
  balanceRaw: ExactBaseUnitAmount,
  balanceUsd: NonNegativeRiskValue,
  marketId: MarketId,
  pendingActions: PendingActions,
  positionState: Schema.optionalKey(IsolatedRiskSnapshot),
  tokenAddress: TokenAddress,
});
export type SupplyBalance = typeof SupplyBalance.Type;

export const DebtBalance = Schema.Struct({
  ...Struct.pick(BorrowApi.DebtBalanceDto.fields, ["tokenSymbol"]),
  apy: ExactDecimal,
  balance: NonNegativeRiskValue,
  balanceRaw: ExactBaseUnitAmount,
  balanceUsd: NonNegativeRiskValue,
  marketId: MarketId,
  pendingActions: PendingActions,
  tokenAddress: TokenAddress,
});
export type DebtBalance = typeof DebtBalance.Type;

/**
 * An owner's whole account in one integration. It decodes whole or not at
 * all: a part left out would read as a debt or collateral the owner lacks.
 */
export const BorrowAccountSnapshot = Schema.Struct({
  address: WalletAddress,
  availableToBorrowUsd: Schema.NullOr(NonNegativeRiskValue),
  currentLtv: NonNegativeRiskValue,
  debtBalances: Schema.Array(DebtBalance),
  healthFactor: Schema.NullOr(NonNegativeRiskValue),
  integrationId: IntegrationId,
  /** The account's own limits, which in e-mode are not its collateral's. */
  liquidationThreshold: RiskRatio,
  maxLtv: RiskRatio,
  netApy: ExactDecimal,
  netWorthUsd: ExactDecimal,
  network: BorrowNetwork,
  supplyBalances: Schema.Array(SupplyBalance),
  totalBorrowedUsd: NonNegativeRiskValue,
  totalCollateralUsd: NonNegativeRiskValue,
  totalSuppliedUsd: NonNegativeRiskValue,
});
export type BorrowAccountSnapshot = typeof BorrowAccountSnapshot.Type;
