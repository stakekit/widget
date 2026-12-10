/**
 * The values a Yield flow's Model and its Steps and Complete pages carry
 * that have no codec of their own: the workflow's state, what Review read,
 * the Handoff's source and the Session's ledger. Checked by shape only.
 */
import { Schema } from "effect";

import { WalletScopeKey } from "../../../domain/wallet/wallet-scope.ts";
import type {
  DirectTransactionLedger,
  TransactionWorkflowState,
} from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import type { ExecutionSubject } from "../model/execution-view.ts";
import type { ExecutionSource } from "../model/workflow-input.ts";

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

export const WorkflowStateSchema = Schema.declare(
  (value: unknown): value is TransactionWorkflowState =>
    isObject(value) && "_tag" in value && "context" in value
);

export const ExecutionSubjectSchema = Schema.declare(
  (value: unknown): value is ExecutionSubject =>
    isObject(value) && "yieldDto" in value && "validators" in value
);

export const ExecutionSourceSchema = Schema.declare(
  (value: unknown): value is ExecutionSource =>
    isObject(value) &&
    "_tag" in value &&
    (value._tag === "Action" || value._tag === "Prepare")
);

export const LedgerSchema = Schema.declare(
  (value: unknown): value is DirectTransactionLedger => isObject(value)
);

export const WalletScopeSchema = Schema.declare(
  (value: unknown): value is WalletScopeKey => value instanceof WalletScopeKey
);
