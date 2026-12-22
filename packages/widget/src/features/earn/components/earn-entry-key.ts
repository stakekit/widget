import { Schema, Predicate } from "effect";
import { Component } from "effect/ui";

import { opaque } from "../../../shared/effect/held-schema.ts";
import type { EarnEntryState } from "../model/earn-selection/entry-state.ts";

/** Held, and compared by reference. */
const EarnEntryStateSchema = opaque(
  "EarnEntryState",
  (value: unknown): value is EarnEntryState =>
    Predicate.isObjectOrArray(value) && "chosen" in value && "entered" in value
);

/**
 * Earn's entry state as its owner shares it: null until the owner first
 * follows the wallet, which a reader resolves the same way meanwhile.
 */
export const EarnEntryShare = Schema.NullOr(EarnEntryStateSchema);

/**
 * The user changed Earn's selection or amount, or the Earn Catalog dropped it:
 * the entry becomes `entry`.
 */
export const ChangedEarnEntry = Schema.TaggedStruct("ChangedEarnEntry", {
  entry: EarnEntryStateSchema,
});

/**
 * The shared key of Earn's entry owner (spec §4), above the Layout's routes:
 * the selection and the amount survive navigation, and start over from one
 * Wallet Scope Owner to another.
 */
export const EarnEntryKey = Component.sharedKey({
  name: "EarnEntry",
  schema: EarnEntryShare,
  message: Schema.Union([ChangedEarnEntry]),
  receives: ["ChangedEarnEntry"],
});

/** `$.send(EarnEntryKey, changedEarnEntry(entry))`. */
export const changedEarnEntry = (entry: EarnEntryState) =>
  ChangedEarnEntry.make({ entry });
