/**
 * The values a Borrow flow's Model and its pages carry that have no codec of
 * their own: the workflow's state and the wallet's scope. Checked by shape
 * only.
 */
import { Schema } from "effect";

import { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import type { TransactionWorkflowState } from "../../../services/transaction-workflow/transaction-workflow-model.ts";

export const WorkflowStateSchema = Schema.declare(
  (value: unknown): value is TransactionWorkflowState =>
    typeof value === "object" &&
    value !== null &&
    "_tag" in value &&
    "context" in value
);

export const WalletScopeSchema = Schema.declare(
  (value: unknown): value is WalletScopeKey => value instanceof WalletScopeKey
);
