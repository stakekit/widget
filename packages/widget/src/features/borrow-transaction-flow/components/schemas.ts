/**
 * The workflow's state, which a Borrow flow's Model and its pages carry and
 * which has no codec of its own. Checked by shape only; the DevTools show it
 * by name.
 */
import type { TransactionWorkflowState } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";

export const WorkflowStateSchema = opaque(
  "TransactionWorkflowState",
  (value: unknown): value is TransactionWorkflowState =>
    typeof value === "object" &&
    value !== null &&
    "_tag" in value &&
    "context" in value
);
