import { Schema, Predicate } from "effect";
import { Component } from "effect/ui";

import { opaque } from "../../../shared/effect/held-schema.ts";
import type { EarnEntryState } from "../model/earn-selection/entry-state.ts";
import type { EarnEntryIntent } from "../model/earn-selection/types.ts";

/**
 * Earn's entry state as its owner shares it: null until the owner first
 * follows the wallet, which a reader resolves the same way meanwhile.
 * Held values, compared by reference.
 */
export const EarnEntryShare = Schema.NullOr(
  opaque(
    "EarnEntryState",
    (value: unknown): value is EarnEntryState =>
      Predicate.isObjectOrArray(value) &&
      "intent" in value &&
      "initializationPhase" in value
  )
);

const EarnEntryIntentSchema = opaque(
  "EarnEntryIntent",
  (value: unknown): value is EarnEntryIntent =>
    Predicate.isObjectOrArray(value) && "stakeAmount" in value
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
