/**
 * The values a Yield flow's Model and its Steps and Complete pages carry
 * that have no codec of their own: what Review read and the Handoff's
 * source. Checked by shape only; the DevTools show them by name.
 */
import { Predicate } from "effect";

import type { ConfidentialPreparation } from "../../../domain/earn/confidential-vault.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import type { ExecutionSubject } from "../model/execution-view.ts";
import type { ExecutionSource } from "../model/workflow-input.ts";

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

export const ConfidentialPreparationSchema = opaque(
  "ConfidentialPreparation",
  (value: unknown): value is ConfidentialPreparation =>
    Predicate.isObjectOrArray(value) && "_tag" in value
);
