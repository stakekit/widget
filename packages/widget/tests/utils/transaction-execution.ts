import {
  getCurrentTransactionWorkflowTransaction,
  isTransactionWorkflowLeaveGuarded,
  isTransactionWorkflowRetryable,
  isTransactionWorkflowSent,
  projectTransactionWorkflowTransactions,
  type TransactionWorkflowState,
} from "../../src/services/transaction-workflow/transaction-workflow-model";

/** What a workflow state shows its flows, in one value for assertions. */
export const projectTransactionExecution = (
  state: TransactionWorkflowState
) => {
  const transactions = projectTransactionWorkflowTransactions(state).map(
    ({ source, ...transaction }) => ({
      ...transaction,
      id: source.transaction.id,
    })
  );
  return {
    currentId:
      getCurrentTransactionWorkflowTransaction(state.context)?.source
        .transaction.id ?? null,
    error: "error" in state ? state.error : null,
    leaveGuarded: isTransactionWorkflowLeaveGuarded(state),
    retryable: isTransactionWorkflowRetryable(state),
    sent: isTransactionWorkflowSent(transactions),
    transactions,
  } as const;
};
