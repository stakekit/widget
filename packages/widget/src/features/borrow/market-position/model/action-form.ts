import type BigNumber from "bignumber.js";

import type { TokenAddress } from "../../../../domain/borrow/ids.ts";
import type { RiskGateBlockReason } from "../../../../domain/borrow/risk-gate.ts";
import { exactDecimal } from "../../../../domain/finance/exact.ts";
import type { TokenBalance } from "../../../../domain/finance/models.ts";
import type { WalletAddress } from "../../../../domain/identity/identifiers.ts";
import type {
  BorrowCollateralToggleActionContext,
  BorrowRepayActionContext,
  BorrowWithdrawActionContext,
  BorrowWithdrawTokenOption,
  BorrowActionPreparation,
  BorrowConstraintWarning,
  CollateralToggleProjection,
  RepayProjection,
  WithdrawProjection,
} from "../../action-preparation/index.ts";
import {
  getBorrowActionRiskBlock,
  prepareBorrowAction,
} from "../../action-preparation/index.ts";

export type BorrowPositionActionFormWarning =
  | "repayDebt"
  | "repayMinimum"
  | "walletBalance"
  | "withdrawBalance"
  | "withdrawLtv"
  | "withdrawRisk";

export type BorrowRepayFormIntent = {
  readonly amount: string;
  readonly repayAll: boolean;
};

export type BorrowRepayFormAction =
  | {
      readonly type: "amount/set";
      readonly amount: BigNumber | number | string;
    }
  | {
      readonly type: "repayAll/set";
      readonly repayAll: boolean;
    }
  | {
      readonly type: "reset";
    };

export type BorrowWithdrawFormIntent = {
  readonly amount: string;
  readonly selectedTokenAddress: TokenAddress | null;
};

export type BorrowWithdrawFormAction =
  | {
      readonly type: "amount/set";
      readonly amount: BigNumber | number | string;
      readonly tokenAddress: TokenAddress;
    }
  | {
      readonly type: "token/select";
      readonly tokenAddress: TokenAddress;
    }
  | {
      readonly type: "reset";
    };

export type BorrowRepayFormView = {
  readonly amount: BigNumber;
  readonly canSubmit: boolean;
  readonly warning: BorrowPositionActionFormWarning | null;
  readonly repayAll: boolean;
  readonly repayUsd: BigNumber;
  readonly preparation: BorrowActionPreparation<RepayProjection>;
};

export type BorrowWithdrawFormView = {
  readonly amount: BigNumber;
  readonly canFillMax: boolean;
  readonly canSubmit: boolean;
  readonly warning: BorrowPositionActionFormWarning | null;
  /** The limit the Risk Gate blocks on; `warning` never repeats it. */
  readonly riskBlock: RiskGateBlockReason | null;
  readonly preparation: BorrowActionPreparation<WithdrawProjection>;
  readonly selectedToken: BorrowWithdrawTokenOption;
  readonly withdrawUsd: BigNumber;
};

export type BorrowCollateralToggleFormView = {
  readonly canSubmit: boolean;
  readonly preparation: BorrowActionPreparation<CollateralToggleProjection>;
  readonly riskBlock: RiskGateBlockReason | null;
};

const toAmountString = (amount: BigNumber | number | string) =>
  exactDecimal(amount).toString(10);

export const makeDefaultBorrowRepayFormIntent = (): BorrowRepayFormIntent => ({
  amount: "0",
  repayAll: false,
});

export const makeDefaultBorrowWithdrawFormIntent =
  (): BorrowWithdrawFormIntent => ({
    amount: "0",
    selectedTokenAddress: null,
  });

export const applyBorrowRepayFormAction = ({
  action,
  intent,
}: {
  readonly action: BorrowRepayFormAction;
  readonly intent: BorrowRepayFormIntent;
}): BorrowRepayFormIntent => {
  switch (action.type) {
    case "amount/set":
      return { ...intent, amount: toAmountString(action.amount) };
    case "repayAll/set":
      return { ...intent, repayAll: action.repayAll };
    case "reset":
      return makeDefaultBorrowRepayFormIntent();
  }
};

export const applyBorrowWithdrawFormAction = (
  action: BorrowWithdrawFormAction
): BorrowWithdrawFormIntent => {
  switch (action.type) {
    case "amount/set":
      return {
        selectedTokenAddress: action.tokenAddress,
        amount: toAmountString(action.amount),
      };
    case "token/select":
      return { amount: "0", selectedTokenAddress: action.tokenAddress };
    case "reset":
      return makeDefaultBorrowWithdrawFormIntent();
  }
};

export const resolveBorrowRepayFormView = ({
  address,
  context,
  intent,
  tokenBalances,
}: {
  readonly address: WalletAddress;
  readonly context: BorrowRepayActionContext;
  readonly intent: BorrowRepayFormIntent;
  readonly tokenBalances: ReadonlyArray<TokenBalance> | null;
}): BorrowRepayFormView => {
  const intentAmount = exactDecimal(intent.amount || 0);
  const preparation = prepareBorrowAction({
    _tag: "RepayDraft",
    address,
    amount: intentAmount,
    context,
    repayAll: intent.repayAll,
    tokenBalances,
  });
  const { projection } = preparation;
  const warnings: ReadonlyArray<BorrowConstraintWarning> =
    preparation._tag === "Ready" ? preparation.warnings : [];
  const getWarning = (): BorrowPositionActionFormWarning | null => {
    if (warnings.includes("AmountExceedsPositionBalance")) return "repayDebt";
    if (warnings.includes("AmountExceedsWalletBalance")) return "walletBalance";
    if (warnings.includes("RemainingDebtBelowMarketMinimum")) {
      return "repayMinimum";
    }
    return null;
  };

  return {
    // Full repayment ignores the typed amount; show what it actually repays.
    amount: intent.repayAll ? projection.effectiveAmount : intentAmount,
    canSubmit: preparation._tag === "Ready",
    preparation,
    repayAll: intent.repayAll,
    repayUsd: projection.repayUsd,
    warning: getWarning(),
  };
};

/** A refresh may reorder or remove a pool's reserves. Offer the new default
 * when the chosen one is gone, but never move an amount to another token. */
export const withdrawInput = (
  { tokens }: BorrowWithdrawActionContext,
  intent: BorrowWithdrawFormIntent
) => {
  const kept =
    intent.selectedTokenAddress === null
      ? tokens[0]
      : tokens.find(
          (token) =>
            token.action.args.tokenAddress === intent.selectedTokenAddress
        );
  return {
    selectedToken: kept ?? tokens[0],
    amount: kept ? intent.amount : "0",
  };
};

/** Max takes the whole balance, so it needs the current one, not the last read. */
export const canFillWithdrawMax = (
  { position }: BorrowWithdrawActionContext,
  { availableAmount }: BorrowWithdrawTokenOption
) => position.upToDate && availableAmount.gt(0);

export const resolveBorrowWithdrawFormView = ({
  address,
  context,
  intent,
}: {
  readonly address: WalletAddress;
  readonly context: BorrowWithdrawActionContext;
  readonly intent: BorrowWithdrawFormIntent;
}): BorrowWithdrawFormView | null => {
  const { selectedToken, amount: entered } = withdrawInput(context, intent);
  if (!selectedToken) return null;

  const amount = exactDecimal(entered || 0);
  const preparation = prepareBorrowAction({
    _tag: "WithdrawDraft",
    address,
    amount,
    context,
    token: selectedToken,
  });
  const { projection } = preparation;
  const warnings: ReadonlyArray<BorrowConstraintWarning> =
    preparation._tag === "Ready" ? preparation.warnings : [];
  const riskBlock = getBorrowActionRiskBlock(preparation);
  const getWarning = (): BorrowPositionActionFormWarning | null => {
    if (warnings.includes("AmountExceedsPositionBalance")) {
      return "withdrawBalance";
    }
    if (warnings.includes("RiskCapacityExceeded")) return "withdrawLtv";
    if (warnings.includes("RiskUnavailable")) return "withdrawRisk";
    return null;
  };

  return {
    amount,
    canFillMax: canFillWithdrawMax(context, selectedToken),
    canSubmit: preparation._tag === "Ready" && riskBlock === null,
    preparation,
    riskBlock,
    selectedToken,
    warning: getWarning(),
    withdrawUsd: projection.withdrawUsd,
  };
};

export const resolveBorrowCollateralToggleFormView = ({
  address,
  context,
}: {
  readonly address: WalletAddress;
  readonly context: BorrowCollateralToggleActionContext;
}): BorrowCollateralToggleFormView => {
  const preparation = prepareBorrowAction({
    _tag: "CollateralToggleIntent",
    address,
    context,
  });
  const riskBlock = getBorrowActionRiskBlock(preparation);

  return {
    canSubmit: preparation._tag === "Ready" && riskBlock === null,
    preparation,
    riskBlock,
  };
};
