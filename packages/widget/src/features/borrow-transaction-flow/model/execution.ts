import type { TFunction } from "i18next";

import type { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import type { TransactionFlowStepsRow } from "../../transaction-flow/views.ts";
import type { BorrowTransactionFlowReview } from "./review.ts";

type ExecutionFailure = NonNullable<TransactionExecution["failure"]>;

/**
 * Whether the transaction that failed may still have reached the network. A
 * wallet's own failure counts: it can fail after it broadcast.
 */
const mayHaveGoneThrough = (failure: ExecutionFailure) =>
  failure._tag === "OutcomeUnknown" ||
  failure._tag === "SubmissionExpired" ||
  failure._tag === "WalletFailed" ||
  failure._tag === "WalletOutcomeUnknown" ||
  (failure._tag === "ConfirmationFailed" && failure.outcome === "Unconfirmed");

/**
 * The steps as Steps lists them, and whether the collateral went in without
 * its borrow: a failure stopped the borrow, even a declined request. A borrow
 * that confirmed, or may have gone through, is never reported as missing: the
 * user would take the loan twice.
 */
export const projectBorrowExecution = (
  execution: TransactionExecution,
  flowAction: BorrowTransactionFlowReview["summary"]["action"],
  t: TFunction
) => {
  const { current, failure, transactions, walletRequest } = execution;
  const rows: Array<TransactionFlowStepsRow> = [];
  for (const step of transactions) {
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
      failure !== null &&
      flowAction === "borrowAndSupply" &&
      transactions.some(
        (step) => step.kind === "Borrow" && step.done && step.type === "SUPPLY"
      ) &&
      !transactions.some(
        (step) =>
          step.kind === "Borrow" &&
          step.type === "BORROW" &&
          (step.done ||
            (step.id === current?.id &&
              (walletRequest !== null || mayHaveGoneThrough(failure))))
      ),
  };
};
