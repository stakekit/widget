import type { TFunction } from "i18next";

import type { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import type { TransactionFlowStepsRow } from "../../transaction-flow/views.ts";
import type { BorrowTransactionFlowReview } from "./review.ts";

/** A stopped borrow leaves any collateral supplied, even on a declined request. */
export const projectBorrowExecution = (
  execution: TransactionExecution,
  flowAction: BorrowTransactionFlowReview["summary"]["action"],
  t: TFunction
) => {
  const rows: Array<TransactionFlowStepsRow> = [];
  for (const step of execution.transactions) {
    if (step.kind !== "Borrow") continue;
    rows.push({
      done: step.done,
      explorerUrl: step.explorerUrl,
      hash: step.hash,
      id: step.id,
      phases: step.phases,
      type: t(`borrow.execution_page.tx_type.${step.type}`),
    });
  }
  return {
    rows,
    collateralSupplied:
      execution.failure !== null &&
      flowAction === "borrowAndSupply" &&
      execution.transactions.some(
        (step) => step.kind === "Borrow" && step.done && step.type === "SUPPLY"
      ),
  };
};
