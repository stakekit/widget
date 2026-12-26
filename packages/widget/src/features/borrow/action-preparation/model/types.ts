import type BigNumber from "bignumber.js";

import type { BorrowPositions } from "../../../../domain/borrow/borrow-positions.ts";
import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import type {
  IntegrationId,
  MarketId,
  TokenAddress,
} from "../../../../domain/borrow/ids.ts";
import type { Integration } from "../../../../domain/borrow/integration.ts";
import type { Market } from "../../../../domain/borrow/market.ts";
import type { BorrowNetwork } from "../../../../domain/borrow/network.ts";
import type { RiskGateVerdict } from "../../../../domain/borrow/risk-gate.ts";
import type { TokenBalance } from "../../../../domain/finance/models.ts";
import type { WalletAddress } from "../../../../domain/identity/identifiers.ts";
import type {
  BorrowConstraintWarning as BorrowFlowConstraintWarning,
  BorrowTransactionFlowReview,
} from "../../../borrow-transaction-flow/index.ts";
import type {
  BorrowCollateralToggleActionContext,
  BorrowRepayActionContext,
  BorrowWithdrawActionContext,
  BorrowWithdrawTokenOption,
} from "./action-context.ts";

export type BorrowConstraintWarning = BorrowFlowConstraintWarning;

export type BorrowRiskProjection =
  | {
      readonly currentHealthFactor: BigNumber | null;
      readonly currentLtv: BigNumber | null;
      readonly maxLtv: BigNumber | null;
      readonly projectedHealthFactor: BigNumber | null;
      readonly projectedLtv: BigNumber;
      readonly status: "available";
    }
  | {
      readonly currentLtv: BigNumber | null;
      readonly status: "unavailable";
    };

export type OpenPositionProjection = {
  readonly _tag: "OpenPosition";
  readonly borrowMaxAmount: BigNumber;
  readonly borrowUsd: BigNumber;
  readonly collateralMaxAmount: BigNumber;
  readonly collateralUsd: BigNumber;
  readonly financials: OpenPositionFinancialFacts;
  readonly risk: BorrowRiskProjection;
};

export type OpenPositionDraft = {
  readonly _tag: "OpenPositionDraft";
  readonly address: WalletAddress;
  readonly borrowAmount: BigNumber;
  readonly collateralAmount: BigNumber;
  readonly collateralToken: CollateralToken;
  readonly integrations: ReadonlyArray<Integration>;
  readonly market: Market;
  /** Only a supply without borrowing can proceed without this read. */
  readonly positions: BorrowPositions | null;
  readonly tokenBalances: ReadonlyArray<TokenBalance>;
};

export type RepayProjection = {
  readonly _tag: "Repay";
  readonly amount: BigNumber;
  readonly effectiveAmount: BigNumber;
  readonly financials: {
    readonly existingDebtUsd: BigNumber;
    readonly projectedDebtUsd: BigNumber | null;
  };
  readonly remainingDebt: BigNumber;
  readonly repayAll: boolean;
  readonly repayUsd: BigNumber;
  readonly risk: BorrowRiskProjection;
};

export type RepayDraft = {
  readonly _tag: "RepayDraft";
  readonly address: WalletAddress;
  readonly amount: BigNumber;
  readonly context: BorrowRepayActionContext;
  readonly repayAll: boolean;
  readonly tokenBalances: ReadonlyArray<TokenBalance> | null;
};

export type WithdrawProjection = {
  readonly _tag: "Withdraw";
  readonly amount: BigNumber;
  readonly financials: {
    readonly existingCollateralUsd: BigNumber;
    readonly projectedCollateralUsd: BigNumber | null;
  };
  readonly risk: BorrowRiskProjection;
  readonly withdrawUsd: BigNumber;
};

export type WithdrawDraft = {
  readonly _tag: "WithdrawDraft";
  readonly address: WalletAddress;
  readonly amount: BigNumber;
  readonly context: BorrowWithdrawActionContext;
  readonly token: BorrowWithdrawTokenOption;
};

export type CollateralToggleProjection = {
  readonly _tag: "CollateralToggle";
  readonly financials: {
    readonly existingCollateralUsd: BigNumber;
  };
  readonly risk: BorrowRiskProjection;
};

export type CollateralToggleIntent = {
  readonly _tag: "CollateralToggleIntent";
  readonly address: WalletAddress;
  readonly context: BorrowCollateralToggleActionContext;
};

export type PreparedActionCommonFacts = {
  readonly address: WalletAddress;
  readonly integrationId: IntegrationId;
  readonly marketId: MarketId;
  readonly marketLabel: string;
  readonly network: BorrowNetwork;
  readonly providerName: string;
  readonly risk: BorrowRiskProjection;
  readonly riskVerdict: RiskGateVerdict;
  readonly warnings: ReadonlyArray<BorrowConstraintWarning>;
};

export type OpenPositionFinancialFacts = {
  readonly existingCollateralUsd: BigNumber | null;
  readonly existingDebtUsd: BigNumber | null;
  readonly projectedCollateralUsd: BigNumber | null;
  readonly projectedDebtUsd: BigNumber | null;
};

type BalanceChange = { readonly before: BigNumber; readonly after: BigNumber };

/** The requested borrow is net; debt opens at the gross principal. */
export type OpenPositionOriginationFacts = {
  readonly debtPrincipalAmount: BigNumber;
  readonly loanTokenPriceUsd: BigNumber;
  readonly originationFeeAmount: BigNumber;
};

export type PreparedActionFacts = PreparedActionCommonFacts &
  (
    | (OpenPositionFinancialFacts &
        OpenPositionOriginationFacts & {
          readonly _tag: "Borrow";
          readonly amount: BigNumber;
          readonly loanTokenAddress: TokenAddress | undefined;
          readonly loanTokenSymbol: string;
        })
    | (OpenPositionFinancialFacts &
        OpenPositionOriginationFacts & {
          readonly _tag: "BorrowAndSupply";
          readonly borrowAmount: BigNumber;
          readonly collateralAmount: BigNumber;
          readonly collateralFeeAmount: BigNumber;
          readonly collateralTokenAddress: TokenAddress | undefined;
          readonly collateralTokenSymbol: string;
          readonly effectiveCollateralAmount: BigNumber;
          readonly loanTokenAddress: TokenAddress | undefined;
          readonly loanTokenSymbol: string;
        })
    | (OpenPositionFinancialFacts & {
        readonly _tag: "Supply";
        readonly amountUsd: BigNumber;
        readonly amount: BigNumber;
        readonly collateralFeeAmount: BigNumber;
        readonly collateralTokenAddress: TokenAddress | undefined;
        readonly collateralTokenSymbol: string;
        readonly effectiveCollateralAmount: BigNumber;
      })
    | {
        readonly _tag: "Repay";
        readonly amount: BigNumber;
        readonly amountUsd: BigNumber;
        readonly debtBalance: BalanceChange;
        readonly existingDebtUsd: BigNumber;
        readonly loanTokenAddress: TokenAddress;
        readonly loanTokenSymbol: string;
        readonly projectedDebtUsd: BigNumber | null;
        readonly repayAll: boolean;
      }
    | {
        readonly _tag: "Withdraw";
        readonly amount: BigNumber;
        readonly amountUsd: BigNumber;
        readonly collateralTokenAddress: TokenAddress;
        readonly collateralTokenSymbol: string;
        readonly existingCollateralUsd: BigNumber;
        readonly projectedCollateralUsd: BigNumber | null;
        readonly suppliedBalance: BalanceChange;
      }
    | {
        readonly _tag: "DisableCollateral" | "EnableCollateral";
        readonly collateralTokenAddress: TokenAddress;
        readonly collateralTokenSymbol: string;
        readonly existingCollateralUsd: BigNumber;
        readonly projectedCollateralUsd: BigNumber | null;
      }
  );

type IdleBorrowActionPreparation<P> = {
  readonly _tag: "Idle";
  readonly projection: P;
};

type ReadyBorrowActionPreparation<P> = {
  readonly _tag: "Ready";
  readonly projection: P;
  readonly review: BorrowTransactionFlowReview;
  readonly warnings: ReadonlyArray<BorrowConstraintWarning>;
};

export type BorrowActionPreparation<P> =
  | IdleBorrowActionPreparation<P>
  | ReadyBorrowActionPreparation<P>;
