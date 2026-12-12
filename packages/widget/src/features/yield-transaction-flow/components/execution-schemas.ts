/**
 * The values a Yield flow's Model and its Steps and Complete pages carry
 * that have no codec of their own: the workflow's state, what Review read,
 * the Handoff's source and the Session's ledger. Checked by shape only; the
 * DevTools show them by name.
 */
import { Predicate } from "effect";

import type { ConfidentialPreparation } from "../../../domain/earn/confidential-vault.ts";
import type {
  DirectTransactionLedger,
  TransactionWorkflowState,
} from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import type { ExecutionSubject } from "../model/execution-view.ts";
import type { ExecutionSource } from "../model/workflow-input.ts";

export const WorkflowStateSchema = opaque(
  "TransactionWorkflowState",
  (value: unknown): value is TransactionWorkflowState =>
    Predicate.isObjectOrArray(value) && "_tag" in value && "context" in value
);

export const ExecutionSubjectSchema = opaque(
  "ExecutionSubject",
  (value: unknown): value is ExecutionSubject =>
    Predicate.isObjectOrArray(value) &&
    "yieldDto" in value &&
    "validators" in value
);

export const ExecutionSourceSchema = opaque(
  "ExecutionSource",
  (value: unknown): value is ExecutionSource =>
    Predicate.isObjectOrArray(value) &&
    "_tag" in value &&
    (value._tag === "Action" || value._tag === "Prepare")
);

export const LedgerSchema = opaque(
  "DirectTransactionLedger",
  (value: unknown): value is DirectTransactionLedger =>
    Predicate.isObjectOrArray(value)
);

export const ConfidentialPreparationSchema = opaque(
  "ConfidentialPreparation",
  (value: unknown): value is ConfidentialPreparation =>
    Predicate.isObjectOrArray(value) && "_tag" in value
);
