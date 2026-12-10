/**
 * The values a Yield flow's Model and its Steps and Complete pages carry
 * that have no codec of their own: the workflow's state, what Review read,
 * the Handoff's source and the Session's ledger. Checked by shape only; the
 * DevTools show them by name.
 */
import type { ConfidentialPreparation } from "../../../domain/earn/confidential-vault.ts";
import type {
  DirectTransactionLedger,
  TransactionWorkflowState,
} from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import type { ExecutionSubject } from "../model/execution-view.ts";
import type { ExecutionSource } from "../model/workflow-input.ts";

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

export const WorkflowStateSchema = opaque(
  "TransactionWorkflowState",
  (value: unknown): value is TransactionWorkflowState =>
    isObject(value) && "_tag" in value && "context" in value
);

export const ExecutionSubjectSchema = opaque(
  "ExecutionSubject",
  (value: unknown): value is ExecutionSubject =>
    isObject(value) && "yieldDto" in value && "validators" in value
);

export const ExecutionSourceSchema = opaque(
  "ExecutionSource",
  (value: unknown): value is ExecutionSource =>
    isObject(value) &&
    "_tag" in value &&
    (value._tag === "Action" || value._tag === "Prepare")
);

export const LedgerSchema = opaque(
  "DirectTransactionLedger",
  (value: unknown): value is DirectTransactionLedger => isObject(value)
);

export const ConfidentialPreparationSchema = opaque(
  "ConfidentialPreparation",
  (value: unknown): value is ConfidentialPreparation =>
    isObject(value) && "_tag" in value
);
