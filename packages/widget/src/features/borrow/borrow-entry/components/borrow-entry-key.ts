import { Schema } from "effect";
import { Component } from "effect/ui";

import { BorrowFormState } from "../model/borrow-form.ts";

/** What the Borrow entry's owner shares: the form, once one was entered. */
export const BorrowEntryShare = Schema.Struct({
  form: Schema.NullOr(BorrowFormState),
});
export type BorrowEntryShare = typeof BorrowEntryShare.Type;

/** The Borrow page changed the form: the owner keeps `form`. */
export const ChangedBorrowForm = Schema.TaggedStruct("ChangedBorrowForm", {
  form: BorrowFormState,
});

/** The shared key of the Borrow entry's owner (spec §4). */
export const BorrowEntryKey = Component.sharedKey({
  name: "BorrowEntry",
  schema: BorrowEntryShare,
  message: Schema.Union([ChangedBorrowForm]),
  receives: ["ChangedBorrowForm"],
});
