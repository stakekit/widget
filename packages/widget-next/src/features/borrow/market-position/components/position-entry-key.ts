import { Schema } from "effect";
import { Component } from "effect/ui";

import { BorrowPositionIntent } from "../model/position-intent.ts";

/** What the market position entry's owner shares: the form being entered. */
export const BorrowPositionEntryShare = Schema.Struct({
  intent: Schema.NullOr(BorrowPositionIntent),
});

/** A position action's form changed: the owner keeps `intent`. */
export const ChangedBorrowPositionIntent = Schema.TaggedStruct(
  "ChangedBorrowPositionIntent",
  { intent: BorrowPositionIntent }
);

/** The shared key of the market position entry's owner (spec §4). */
export const BorrowPositionEntryKey = Component.sharedKey({
  name: "BorrowPositionEntry",
  schema: BorrowPositionEntryShare,
  message: Schema.Union([ChangedBorrowPositionIntent]),
  receives: ["ChangedBorrowPositionIntent"],
});
