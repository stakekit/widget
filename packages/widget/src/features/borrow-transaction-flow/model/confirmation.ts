import { Schema } from "effect";

import { Action } from "../../../domain/borrow/action.ts";

/**
 * What confirming Review came to: the action the API created, or why it
 * created none, as Review explains it (an Action Rejection Reason, never an
 * error modal).
 */
export const ActionCreation = Schema.TaggedUnion({
  Created: { action: Schema.toType(Action) },
  /** The API refused the action; its reason arrives in English only. */
  Rejected: { reason: Schema.String },
  /** The action could not be prepared for any other reason. */
  Failed: {},
});
export type ActionCreation = typeof ActionCreation.Type;

/** Why the last confirmation failed, as Review explains it. */
export type ConfirmationFailure = Exclude<ActionCreation, { _tag: "Created" }>;
