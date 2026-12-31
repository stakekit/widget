import type BigNumber from "bignumber.js";

import type {
  DebtBalance,
  SupplyBalance,
} from "../../../../domain/borrow/borrow-account-snapshot.ts";
import type { CollateralToken } from "../../../../domain/borrow/collateral-token.ts";
import type { MarketPosition } from "../../../../domain/borrow/market-position.ts";
import type {
  DisableCollateralPendingAction,
  EnableCollateralPendingAction,
  RepayPendingAction,
  WithdrawPendingAction,
} from "../../../../domain/borrow/pending-action.ts";

export type BorrowWithdrawTokenOption = {
  readonly action: WithdrawPendingAction;
  readonly availableAmount: BigNumber;
  readonly collateralToken: CollateralToken;
  readonly supplyBalance: SupplyBalance;
};

export type BorrowRepayActionContext = {
  readonly action: RepayPendingAction;
  readonly debtBalance: DebtBalance;
  readonly position: MarketPosition;
  readonly type: "repay";
};

export type BorrowWithdrawActionContext = {
  readonly position: MarketPosition;
  readonly tokens: ReadonlyArray<BorrowWithdrawTokenOption>;
  readonly type: "withdraw";
};

export type BorrowCollateralToggleActionContext = {
  readonly action:
    | DisableCollateralPendingAction
    | EnableCollateralPendingAction;
  readonly position: MarketPosition;
  readonly supplyBalance: SupplyBalance;
  readonly type: "disableCollateral" | "enableCollateral";
};

export type BorrowPositionPendingActionContext =
  | BorrowRepayActionContext
  | BorrowWithdrawActionContext
  | BorrowCollateralToggleActionContext;
