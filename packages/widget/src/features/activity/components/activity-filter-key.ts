import { Schema } from "effect";
import { Component } from "effect/ui";

/** The Activity filter: a category's feed, All, or Other. */
export const ActivityFilterShare = Schema.Literals([
  "all",
  "stake",
  "defi",
  "rwa",
  "borrow",
  "other",
  "pending",
]);

/** The user chose a filter chip. */
export const SelectedActivityFilter = Schema.TaggedStruct(
  "SelectedActivityFilter",
  { filter: ActivityFilterShare }
);

/**
 * The filter survives opening an action and coming back (spec §4).
 */
export const ActivityFilterKey = Component.sharedKey({
  name: "ActivityFilter",
  schema: ActivityFilterShare,
  message: Schema.Union([SelectedActivityFilter]),
  receives: ["SelectedActivityFilter"],
});
