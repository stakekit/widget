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
]);

/** The user chose a filter chip. */
export const SelectedActivityFilter = Schema.TaggedStruct(
  "SelectedActivityFilter",
  { filter: ActivityFilterShare }
);

/**
 * The shared key of the Activity filter (spec §4), owned by the shell above
 * the routes: the chosen filter survives opening an action and coming back.
 */
export const ActivityFilterKey = Component.sharedKey({
  name: "ActivityFilter",
  schema: ActivityFilterShare,
  message: Schema.Union([SelectedActivityFilter]),
  receives: ["SelectedActivityFilter"],
});
