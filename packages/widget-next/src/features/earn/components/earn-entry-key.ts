import { Schema } from "effect";
import { Component } from "effect/ui";

import type { EarnEntryState } from "../model/earn-selection/entry-state.ts";
import type { EarnEntryIntent } from "../model/earn-selection/types.ts";

/**
 * Earn's entry state as its owner shares it: null until the owner first
 * follows the wallet, which a reader resolves the same way meanwhile.
 * Held values, compared by reference.
 */
export const EarnEntryShare = Schema.NullOr(
  Schema.declare(
    (value: unknown): value is EarnEntryState =>
      typeof value === "object" &&
      value !== null &&
      "intent" in value &&
      "initializationPhase" in value
  )
);

const EarnEntryIntentSchema = Schema.declare(
  (value: unknown): value is EarnEntryIntent =>
    typeof value === "object" && value !== null && "stakeAmount" in value
);

/** The user changed Earn's selection or amount: the entry takes `intent`. */
export const ChangedEarnIntent = Schema.TaggedStruct("ChangedEarnIntent", {
  intent: EarnEntryIntentSchema,
});

/**
 * The shared key of Earn's entry owner (spec §4), above the Layout's routes:
 * the selection and the amount survive navigation, and start over for a new
 * Wallet Scope Owner.
 */
export const EarnEntryKey = Component.sharedKey({
  name: "EarnEntry",
  schema: EarnEntryShare,
  message: Schema.Union([ChangedEarnIntent]),
  receives: ["ChangedEarnIntent"],
});

/** `$.send(EarnEntryKey, changedEarnIntent(intent))`. */
export const changedEarnIntent = (intent: EarnEntryIntent) =>
  ChangedEarnIntent.make({ intent });
